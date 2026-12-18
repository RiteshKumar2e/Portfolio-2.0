"""Turso-backed storage for visitor analytics: ingest and every dashboard query.

All methods are synchronous (the Turso client speaks plain HTTP); routes call
them through `run_in_threadpool`. There is deliberately no fallback store: if
Turso is not configured, analytics is off, and the portfolio does not notice.
"""

import calendar
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..turso import TursoClient
from .classify import (
    classify_referrer,
    clean,
    normalise_page,
    parse_user_agent,
    referrer_host,
    utm_from,
)
from .migrations import SchemaGuard

logger = logging.getLogger("ai-portfolio.analytics.store")

IST_OFFSET = 19800  # seconds; every "day" in the dashboard is an Indian day

# Event types the tracker may send. Anything else is dropped.
INTERACTIONS = {
    "resume_download",
    "resume_view",
    "project_click",
    "project_view",
    "case_open",
    "link_click",
    "contact",
    "chat_open",
    "engage",
    "nav_click",
    "button_click",
}
# Stored with the events but not counted as interactions (bounce rate stays honest).
MARKERS = {"visit"}
EVENT_TYPES = {"pageview", "heartbeat", "end"} | INTERACTIONS | MARKERS
# Clicks that get their own email. Passive ones (a project card scrolled past) do not.
EMAIL_CLICKS = INTERACTIONS - {"project_view", "engage"}
NAV_TYPES = {"navigate", "reload", "back_forward", "prerender", "restore"}

MAX_EVENTS_PER_SESSION = 3000
_ID = re.compile(r"^[vs]-[A-Za-z0-9]{8,32}$")
_EVENT_ID = re.compile(r"^e-[A-Za-z0-9]{8,32}$")


# -- payload ----------------------------------------------------------------


class TrackEvent(BaseModel):
    model_config = ConfigDict(extra="ignore")

    type: str
    # Random id from the browser: a beacon sent twice is stored and emailed once.
    id: str = ""
    # How long ago the browser recorded it, so a batch flushed late keeps its order.
    age_ms: int = 0
    page: str = ""
    title: str = ""
    label: str = ""
    target: str = ""
    text: str = ""  # visible text of what was clicked
    el: str = ""  # element type: link, button, menu, card, ...
    prev: str = ""  # the section the visitor was on before
    nav: str = ""  # page load type: navigate, reload, back_forward

    @field_validator("type", "id", "page", "title", "label", "target", "text", "el", "prev", "nav", mode="before")
    @classmethod
    def _bounded(cls, value: object) -> str:
        # Over-long values are cut, not rejected: one odd page title must not
        # throw away the whole batch. The request body itself is capped at 32 KB.
        return "" if value is None else str(value)[:600]


class TrackBatch(BaseModel):
    """One flush from one browser tab: a session and what happened in it."""

    model_config = ConfigDict(extra="ignore")

    v: str = Field(description="anonymous visitor id (random, stored in the browser)")
    s: str = Field(description="session id (random, expires after 30 idle minutes)")
    events: list[TrackEvent] = Field(default_factory=list, max_length=60)
    landing: str = ""
    referrer: str = ""
    screen: str = ""
    lang: str = ""
    tz: str = ""
    webdriver: bool = False

    @field_validator("landing", "referrer", "screen", "lang", "tz", mode="before")
    @classmethod
    def _bounded(cls, value: object) -> str:
        return "" if value is None else str(value)[:600]

    @field_validator("v", "s")
    @classmethod
    def _id_shape(cls, value: str) -> str:
        if not _ID.match(value or ""):
            raise ValueError("malformed id")
        return value


@dataclass
class IngestResult:
    stored: bool
    session: dict[str, Any] = field(default_factory=dict)
    # One entry per event that deserves its own email: {"kind", "key", "event"}.
    notices: list[dict[str, Any]] = field(default_factory=list)


def _target(raw: str) -> str:
    """An outbound URL without its query string: host + path only."""
    text = clean(raw, 600)
    match = re.match(r"^(?:https?:)?//([^/?#]+)([^?#]*)", text)
    if match:
        host = match.group(1).lower().removeprefix("www.")
        return (host + match.group(2).rstrip("/"))[:200]
    if text.startswith("mailto:"):
        return "mailto"
    return normalise_page(text)[:200]


def _ist_day(ts: int) -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(ts + IST_OFFSET))


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class AnalyticsStore:
    def __init__(self, turso: TursoClient, own_hosts: tuple[str, ...] = ()) -> None:
        self.turso = turso
        self.own_hosts = own_hosts
        self._schema = SchemaGuard(turso)

    @property
    def enabled(self) -> bool:
        return self.turso.enabled

    def ready(self) -> None:
        self._schema.ensure()

    def _run(self, statements: list[tuple[str, tuple]]) -> list[list[dict[str, Any]]]:
        self.ready()
        return self.turso.batch(statements)

    # -- ingest ---------------------------------------------------------------

    def ingest(
        self,
        batch: TrackBatch,
        user_agent: str,
        geo: dict[str, str],
        alerts_enabled: tuple[str, ...] = (),
        now: Optional[int] = None,
    ) -> IngestResult:
        now = int(now or time.time())
        events = []
        for event in batch.events:
            kind = clean(event.type, 32).lower()
            if kind not in EVENT_TYPES:
                continue
            age = min(max(int(event.age_ms or 0), 0), 15 * 60 * 1000) // 1000
            nav = clean(event.nav, 20).lower()
            events.append(
                {
                    "type": kind,
                    "id": event.id if _EVENT_ID.match(event.id or "") else "",
                    "ts": now - age,
                    "page": normalise_page(event.page) if event.page else "",
                    "title": clean(event.title, 120),
                    "label": clean(event.label, 120),
                    "target": _target(event.target) if event.target else "",
                    "text": clean(event.text, 120),
                    "element": clean(event.el, 40).lower(),
                    "prev_page": normalise_page(event.prev) if event.prev else "",
                    "nav": nav if nav in NAV_TYPES else "",
                }
            )
        if not events:
            return IngestResult(stored=False)

        existing, visitor, seen = self._run(
            [
                ("SELECT * FROM analytics_sessions WHERE session_id = ?", (batch.s,)),
                ("SELECT sessions FROM analytics_visitors WHERE visitor_id = ?", (batch.v,)),
                ("SELECT DISTINCT page FROM analytics_pageviews WHERE session_id = ?", (batch.s,)),
            ]
        )
        seen_pages = {row["page"] for row in seen}
        session = existing[0] if existing else None
        if session and session["visitor_id"] != batch.v:
            return IngestResult(stored=False)  # someone replaying another browser's id

        over_cap = bool(session) and session["events"] + session["page_views"] >= MAX_EVENTS_PER_SESSION
        last_page = session["current_page"] if session else ""
        pageviews, interactions, markers = [], [], []
        for event in events:
            if event["type"] == "pageview" and event["page"]:
                if event["page"] != last_page:  # a re-render is not a new view
                    pageviews.append(event)
                    last_page = event["page"]
            elif event["type"] in INTERACTIONS:
                interactions.append(event)
            elif event["type"] in MARKERS:
                markers.append(event)
        if over_cap:
            pageviews, interactions, markers = [], [], []

        first_ts = min(event["ts"] for event in events)
        last_ts = max(event["ts"] for event in events)
        ended = events[-1]["type"] == "end"
        writes: list[tuple[str, tuple]] = []

        if session is None:
            agent = parse_user_agent(user_agent)
            utm = utm_from(batch.landing)
            returning = bool(visitor) and (visitor[0]["sessions"] or 0) >= 1
            landing = normalise_page(batch.landing) if batch.landing else (pageviews[0]["page"] if pageviews else "/")
            session = {
                "session_id": batch.s,
                "visitor_id": batch.v,
                "started_at": first_ts,
                "last_seen_at": last_ts,
                "ended_at": now if ended else None,
                "duration_s": max(0, last_ts - first_ts),
                "is_returning": int(returning),
                "landing_page": landing,
                "current_page": last_page or landing,
                "referrer_host": referrer_host(batch.referrer)[:120],
                "referrer_source": classify_referrer(batch.referrer, utm["source"], self.own_hosts),
                "utm_source": utm["source"],
                "utm_medium": utm["medium"],
                "utm_campaign": utm["campaign"],
                "country": clean(geo.get("country"), 60),
                "region": clean(geo.get("region"), 80),
                "city": clean(geo.get("city"), 80),
                **agent,
                "screen": clean(batch.screen, 20),
                "language": clean(batch.lang, 40),
                "timezone": clean(batch.tz, 60),
                "page_views": len(pageviews),
                "events": len(interactions),
                "alert_state": 0,
            }
            new_session = True
            columns = list(session)
            writes.append(
                (
                    f"INSERT OR IGNORE INTO analytics_sessions ({', '.join(columns)}) "
                    f"VALUES ({', '.join('?' for _ in columns)})",
                    tuple(session[c] for c in columns),
                )
            )
            writes.append(
                (
                    "INSERT INTO analytics_visitors (visitor_id, first_seen, last_seen, sessions) VALUES (?, ?, ?, 1) "
                    "ON CONFLICT(visitor_id) DO UPDATE SET last_seen = excluded.last_seen, sessions = sessions + 1",
                    (batch.v, first_ts, last_ts),
                )
            )
        else:
            new_session = False
            last_seen = max(session["last_seen_at"], last_ts)
            session.update(
                last_seen_at=last_seen,
                duration_s=max(session["duration_s"], last_seen - session["started_at"]),
                current_page=last_page or session["current_page"],
                page_views=session["page_views"] + len(pageviews),
                events=session["events"] + len(interactions),
                # Activity after an `end` (a tab restored from the back/forward
                # cache) reopens the session; a final `end` closes it.
                ended_at=now if ended else None,
            )
            writes.append(
                (
                    "UPDATE analytics_sessions SET last_seen_at = ?, duration_s = ?, current_page = ?, "
                    "page_views = ?, events = ?, ended_at = ? WHERE session_id = ?",
                    (
                        session["last_seen_at"],
                        session["duration_s"],
                        session["current_page"],
                        session["page_views"],
                        session["events"],
                        session["ended_at"],
                        batch.s,
                    ),
                )
            )
            writes.append(
                (
                    "UPDATE analytics_visitors SET last_seen = MAX(last_seen, ?) WHERE visitor_id = ?",
                    (last_seen, batch.v),
                )
            )

        for pv in pageviews:
            writes.append(
                (
                    "INSERT INTO analytics_pageviews (session_id, visitor_id, ts, page, title) VALUES (?, ?, ?, ?, ?)",
                    (batch.s, batch.v, pv["ts"], pv["page"], pv["title"]),
                )
            )
        for ev in interactions + markers:
            writes.append(
                (
                    "INSERT OR IGNORE INTO analytics_events "
                    "(session_id, visitor_id, ts, type, label, target, page, event_id, element, prev_page, nav) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        batch.s, batch.v, ev["ts"], ev["type"], ev["label"], ev["target"], ev["page"],
                        ev["id"] or None, ev["element"], ev["prev_page"], ev["nav"],
                    ),
                )
            )
        self._run(writes)
        session["new_session"] = new_session
        return IngestResult(stored=True, session=session, notices=self._notices(batch.s, events, seen_pages, alerts_enabled))

    @staticmethod
    def _notices(
        session_id: str, events: list[dict[str, Any]], seen_pages: set[str], enabled: tuple[str, ...]
    ) -> list[dict[str, Any]]:
        """Every event in this batch that gets its own email, in order.

        The dedupe key is what makes it exactly-once: the email log has a
        UNIQUE index on it, so a beacon delivered twice, or two serverless
        instances racing, still produce one email.
        """
        if "off" in enabled:
            return []
        notices: list[dict[str, Any]] = []
        landing = {ev["page"] for ev in events if ev["type"] == "visit"}
        for ev in events:
            fallback = f"{session_id}:{ev['ts']}:{ev['type']}:{ev['label'] or ev['page']}"
            if ev["type"] == "visit" and "visit" in enabled:
                notices.append({"kind": "visit", "key": f"event:{ev['id'] or fallback}", "event": ev})
            elif ev["type"] == "pageview" and "section" in enabled and ev["page"]:
                # First view of a section in this visit; the landing section is
                # already covered by the visit email.
                if ev["page"] in seen_pages or ev["page"] in landing:
                    seen_pages.add(ev["page"])
                    continue
                seen_pages.add(ev["page"])
                notices.append({"kind": "section", "key": f"section:{session_id}:{ev['page']}", "event": ev})
            elif ev["type"] in EMAIL_CLICKS and "click" in enabled:
                notices.append({"kind": "click", "key": f"event:{ev['id'] or fallback}", "event": ev})
        return notices

    # -- email log -------------------------------------------------------------

    def claim_email(
        self, dedupe_key: str, kind: str, subject: str, session_id: str = "", body: str = "", event_id: str = ""
    ) -> Optional[int]:
        """Reserve a notification as 'pending'. None if this key was already claimed.

        `body` (JSON of the rendered email) is kept until the email is sent, so a
        failed send can be retried later without the original request.
        """
        rows = self._run(
            [
                (
                    "INSERT INTO analytics_email_log "
                    "(dedupe_key, kind, subject, status, session_id, created_at, body, event_id) "
                    "VALUES (?, ?, ?, 'pending', ?, ?, ?, ?) ON CONFLICT(dedupe_key) DO NOTHING RETURNING id",
                    (dedupe_key, kind, subject[:200], session_id, int(time.time()), body, event_id),
                )
            ]
        )[0]
        return rows[0]["id"] if rows else None

    def finish_email(self, email_id: int, status: str, attempts: int, error: str = "") -> None:
        """Record the outcome. The stored body is dropped once it is no longer needed."""
        keep_body = status == "failed"
        self._run(
            [
                (
                    "UPDATE analytics_email_log SET status = ?, attempts = ?, error = ?, sent_at = ?"
                    + ("" if keep_body else ", body = ''")
                    + " WHERE id = ?",
                    (status, attempts, error[:500], int(time.time()) if status == "sent" else None, email_id),
                )
            ]
        )

    def alerts_sent_since(self, since: int, session_id: str = "") -> int:
        """Event emails sent (or being sent) since `since`, overall or for one visit."""
        sql = (
            "SELECT COUNT(*) AS n FROM analytics_email_log "
            "WHERE kind IN ('visit', 'section', 'click') AND status IN ('sent', 'pending') AND created_at >= ?"
        )
        args: tuple = (since,)
        if session_id:
            sql += " AND session_id = ?"
            args += (session_id,)
        rows = self._run([(sql, args)])[0]
        return rows[0]["n"] if rows else 0

    def retryable_emails(self, max_attempts: int, now: Optional[int] = None, limit: int = 5) -> list[dict[str, Any]]:
        """Failed sends with attempts left, and 'pending' ones abandoned by a
        crashed or timed-out function (older than two minutes)."""
        now = int(now or time.time())
        return self._run(
            [
                (
                    "SELECT id, kind, subject, attempts, body FROM analytics_email_log "
                    "WHERE body != '' AND attempts < ? AND created_at >= ? AND "
                    "(status = 'failed' OR (status = 'pending' AND created_at < ?)) "
                    "ORDER BY id LIMIT ?",
                    (max_attempts, now - 86400, now - 120, limit),
                )
            ]
        )[0]

    def lease_email(self, email_id: int) -> bool:
        """Take a retryable email for this worker; False if another one got it first."""
        rows = self._run(
            [
                (
                    "UPDATE analytics_email_log SET status = 'retrying' "
                    "WHERE id = ? AND status IN ('failed', 'pending') RETURNING id",
                    (email_id,),
                )
            ]
        )[0]
        return bool(rows)

    def email_log(self, limit: int = 20) -> list[dict[str, Any]]:
        return self._run(
            [
                (
                    "SELECT id, kind, subject, status, attempts, error, created_at, sent_at "
                    "FROM analytics_email_log ORDER BY id DESC LIMIT ?",
                    (limit,),
                )
            ]
        )[0]

    # -- reads -----------------------------------------------------------------

    def session_detail(self, session_id: str) -> Optional[dict[str, Any]]:
        session, pageviews, events = self._run(
            [
                ("SELECT * FROM analytics_sessions WHERE session_id = ?", (session_id,)),
                (
                    "SELECT ts, page, title FROM analytics_pageviews WHERE session_id = ? ORDER BY ts, id LIMIT 500",
                    (session_id,),
                ),
                (
                    "SELECT ts, type, label, target, page FROM analytics_events WHERE session_id = ? "
                    "ORDER BY ts, id LIMIT 500",
                    (session_id,),
                ),
            ]
        )
        if not session:
            return None
        return {"session": session[0], "pageviews": pageviews, "events": events}

    def live(self, window: int, now: Optional[int] = None) -> list[dict[str, Any]]:
        cutoff = int(now or time.time()) - window
        return self._run(
            [
                (
                    "SELECT session_id, visitor_id, started_at, last_seen_at, current_page, landing_page, "
                    "city, region, country, device, browser, os, referrer_source, is_returning, page_views "
                    "FROM analytics_sessions WHERE last_seen_at >= ? AND ended_at IS NULL "
                    "ORDER BY last_seen_at DESC LIMIT 100",
                    (cutoff,),
                )
            ]
        )[0]

    def sessions(
        self, start: int, end: int, search: str = "", limit: int = 25, offset: int = 0
    ) -> tuple[list[dict[str, Any]], int]:
        where = "started_at >= ? AND started_at < ?"
        args: tuple = (start, end)
        if search.strip():
            where += (
                " AND (visitor_id || ' ' || session_id || ' ' || city || ' ' || region || ' ' || country || ' ' || "
                "browser || ' ' || os || ' ' || device || ' ' || referrer_source || ' ' || referrer_host || ' ' || "
                "landing_page || ' ' || current_page) LIKE ? ESCAPE '\\'"
            )
            args += (f"%{_escape_like(search.strip()[:100])}%",)
        rows, total = self._run(
            [
                (
                    "SELECT session_id, visitor_id, started_at, last_seen_at, ended_at, duration_s, is_returning, "
                    "landing_page, current_page, referrer_source, referrer_host, country, region, city, browser, "
                    "browser_version, os, device, page_views, events "
                    f"FROM analytics_sessions WHERE {where} ORDER BY started_at DESC LIMIT ? OFFSET ?",
                    args + (limit, offset),
                ),
                (f"SELECT COUNT(*) AS n FROM analytics_sessions WHERE {where}", args),
            ]
        )
        return rows, (total[0]["n"] if total else 0)

    def overview(self, start: int, end: int, live_window: int, now: Optional[int] = None) -> dict[str, Any]:
        now = int(now or time.time())
        r = (start, end)
        day = f"date(started_at + {IST_OFFSET}, 'unixepoch')"
        week = f"date(started_at + {IST_OFFSET}, 'unixepoch', '-6 days', 'weekday 1')"
        month = f"strftime('%Y-%m', started_at + {IST_OFFSET}, 'unixepoch')"
        in_range = "started_at >= ? AND started_at < ?"
        ev_range = "ts >= ? AND ts < ?"

        def breakdown(column: str, limit: int = 10) -> tuple[str, tuple]:
            return (
                f"SELECT {column} AS name, COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS visitors "
                f"FROM analytics_sessions WHERE {in_range} GROUP BY {column} ORDER BY visits DESC LIMIT {limit}",
                r,
            )

        def trend(expr: str) -> tuple[str, tuple]:
            return (
                f"SELECT {expr} AS period, COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS visitors, "
                f"SUM(page_views) AS pageviews FROM analytics_sessions WHERE {in_range} "
                "GROUP BY period ORDER BY period",
                r,
            )

        (
            totals,
            pageviews,
            live,
            countries,
            cities,
            browsers,
            devices,
            oses,
            sources,
            pages,
            daily,
            weekly,
            monthly,
            resume,
            projects,
            links,
            contact,
            recent,
            emails,
        ) = self._run(
            [
                (
                    "SELECT COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS visitors, "
                    "COUNT(DISTINCT CASE WHEN is_returning = 1 THEN visitor_id END) AS returning_visitors, "
                    "COUNT(DISTINCT CASE WHEN is_returning = 0 THEN visitor_id END) AS new_visitors, "
                    "COALESCE(AVG(duration_s), 0) AS avg_duration, "
                    "SUM(CASE WHEN page_views <= 1 AND events = 0 AND duration_s < 15 THEN 1 ELSE 0 END) AS bounces "
                    f"FROM analytics_sessions WHERE {in_range}",
                    r,
                ),
                (f"SELECT COUNT(*) AS n FROM analytics_pageviews WHERE {ev_range}", r),
                (
                    "SELECT COUNT(*) AS n FROM analytics_sessions WHERE last_seen_at >= ? AND ended_at IS NULL",
                    (now - live_window,),
                ),
                breakdown("country", 15),
                (
                    "SELECT city, region, country, COUNT(*) AS visits, COUNT(DISTINCT visitor_id) AS visitors "
                    f"FROM analytics_sessions WHERE {in_range} AND city != '' "
                    "GROUP BY city, region, country ORDER BY visits DESC LIMIT 12",
                    r,
                ),
                breakdown("browser"),
                breakdown("device"),
                breakdown("os"),
                breakdown("referrer_source", 12),
                (
                    "SELECT page, COUNT(*) AS views, COUNT(DISTINCT session_id) AS visits "
                    f"FROM analytics_pageviews WHERE {ev_range} GROUP BY page ORDER BY views DESC LIMIT 15",
                    r,
                ),
                trend(day),
                trend(week),
                trend(month),
                (
                    "SELECT type, label, COUNT(*) AS n, COUNT(DISTINCT visitor_id) AS visitors FROM analytics_events "
                    f"WHERE type IN ('resume_download', 'resume_view') AND {ev_range} "
                    "GROUP BY type, label ORDER BY n DESC",
                    r,
                ),
                (
                    "SELECT label, SUM(type = 'project_view') AS views, SUM(type = 'project_click') AS clicks, "
                    "SUM(type = 'case_open') AS opens, COUNT(DISTINCT visitor_id) AS visitors FROM analytics_events "
                    f"WHERE type IN ('project_view', 'project_click', 'case_open') AND {ev_range} AND label != '' "
                    "GROUP BY label ORDER BY clicks DESC, opens DESC, views DESC LIMIT 20",
                    r,
                ),
                (
                    "SELECT target, COUNT(*) AS n, COUNT(DISTINCT visitor_id) AS visitors FROM analytics_events "
                    f"WHERE type = 'link_click' AND {ev_range} GROUP BY target ORDER BY n DESC LIMIT 12",
                    r,
                ),
                (
                    "SELECT type, label, COUNT(*) AS n FROM analytics_events "
                    f"WHERE type IN ('contact', 'chat_open') AND {ev_range} GROUP BY type, label ORDER BY n DESC LIMIT 12",
                    r,
                ),
                (
                    "SELECT a.ts, a.type, a.label, a.page, a.session_id, s.city, s.country, s.device, s.browser "
                    "FROM (SELECT ts, 'pageview' AS type, title AS label, page, session_id FROM analytics_pageviews "
                    f"WHERE {ev_range} UNION ALL SELECT ts, type, label, page, session_id FROM analytics_events "
                    f"WHERE {ev_range}) AS a LEFT JOIN analytics_sessions AS s ON s.session_id = a.session_id "
                    "ORDER BY a.ts DESC LIMIT 30",
                    r + r,
                ),
                (
                    "SELECT kind, status, COUNT(*) AS n FROM analytics_email_log "
                    "WHERE created_at >= ? AND created_at < ? GROUP BY kind, status",
                    r,
                ),
            ]
        )
        t = totals[0] if totals else {}
        visits = t.get("visits") or 0
        return {
            "range": {"start": start, "end": end},
            "totals": {
                "visits": visits,
                "visitors": t.get("visitors") or 0,
                "new_visitors": t.get("new_visitors") or 0,
                "returning_visitors": t.get("returning_visitors") or 0,
                "pageviews": pageviews[0]["n"] if pageviews else 0,
                "avg_duration_s": round(float(t.get("avg_duration") or 0), 1),
                "bounce_rate": round((t.get("bounces") or 0) / visits, 3) if visits else 0,
                "live": live[0]["n"] if live else 0,
            },
            "countries": countries,
            "cities": cities,
            "browsers": browsers,
            "devices": devices,
            "os": oses,
            "sources": sources,
            "pages": pages,
            "trend": {"daily": daily, "weekly": weekly, "monthly": monthly},
            "resume": resume,
            "projects": projects,
            "links": links,
            "contact": contact,
            "recent": recent,
            "emails": emails,
        }

    def notable_sessions(self, start: int, end: int, limit: int = 10) -> list[dict[str, Any]]:
        return self._run(
            [
                (
                    "SELECT session_id, started_at, duration_s, page_views, events, is_returning, city, region, "
                    "country, device, browser, os, referrer_source, landing_page FROM analytics_sessions "
                    "WHERE started_at >= ? AND started_at < ? ORDER BY events DESC, duration_s DESC LIMIT ?",
                    (start, end, limit),
                )
            ]
        )[0]

    def session_activity(self, session_id: str, limit: int = 25) -> list[dict[str, Any]]:
        return self._run(
            [
                (
                    "SELECT ts, 'pageview' AS type, title AS label, page FROM analytics_pageviews WHERE session_id = ? "
                    "UNION ALL SELECT ts, type, label, page FROM analytics_events WHERE session_id = ? "
                    "ORDER BY ts LIMIT ?",
                    (session_id, session_id, limit),
                )
            ]
        )[0]

    def purge(self, retention_days: int, now: Optional[int] = None) -> int:
        if retention_days <= 0:
            return 0
        cutoff = int(now or time.time()) - retention_days * 86400
        self._run(
            [
                ("DELETE FROM analytics_pageviews WHERE ts < ?", (cutoff,)),
                ("DELETE FROM analytics_events WHERE ts < ?", (cutoff,)),
                ("DELETE FROM analytics_sessions WHERE started_at < ?", (cutoff,)),
                ("DELETE FROM analytics_visitors WHERE last_seen < ?", (cutoff,)),
                ("DELETE FROM analytics_email_log WHERE created_at < ?", (cutoff,)),
            ]
        )
        return cutoff


def ist_day_bounds(day: str) -> tuple[int, int]:
    """'2026-12-18' -> [00:00 IST, next 00:00 IST) as Unix seconds."""
    start = calendar.timegm(time.strptime(day, "%Y-%m-%d")) - IST_OFFSET
    return start, start + 86400


__all__ = [
    "AnalyticsStore",
    "TrackBatch",
    "TrackEvent",
    "IngestResult",
    "ist_day_bounds",
    "_ist_day",
]
