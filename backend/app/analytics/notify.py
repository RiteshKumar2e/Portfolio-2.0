"""Which visits deserve an email, the email bodies, and the daily summary.

Anti-spam, in layers:
  * a session announces itself at most once (alert bits on the session row);
  * every email has a dedupe key with a UNIQUE index in analytics_email_log,
    so two serverless instances racing on the same visit send one email:
      new:<visitor>                 a visitor's first engaged visit, ever
      returning:<visitor>:<day>     at most one per returning visitor per day
      resume:<visitor>:<day>        at most one résumé alert per visitor per day
      summary:<day>                 one daily summary per day
  * a global hourly ceiling (ANALYTICS_ALERT_MAX_PER_HOUR); alerts beyond it are
    logged as "suppressed" and show up in the daily summary instead.
"""

import html
import logging
import time
from typing import Any, Optional

from ..config import Settings
from .mailer import SendResult, SMTPMailer
from .store import ALERT_RESUME, ALERT_VISIT, IST_OFFSET, AnalyticsStore, IngestResult, _ist_day, ist_day_bounds

logger = logging.getLogger("ai-portfolio.analytics.notify")

COUNTRIES = {
    "IN": "India", "US": "United States", "GB": "United Kingdom", "CA": "Canada", "DE": "Germany",
    "FR": "France", "NL": "Netherlands", "IE": "Ireland", "AU": "Australia", "SG": "Singapore",
    "AE": "United Arab Emirates", "SA": "Saudi Arabia", "JP": "Japan", "KR": "South Korea",
    "CN": "China", "HK": "Hong Kong", "BD": "Bangladesh", "NP": "Nepal", "PK": "Pakistan",
    "LK": "Sri Lanka", "BR": "Brazil", "ES": "Spain", "IT": "Italy", "SE": "Sweden",
    "CH": "Switzerland", "PL": "Poland", "IL": "Israel", "NZ": "New Zealand", "ZA": "South Africa",
}

EVENT_LABELS = {
    "pageview": "Viewed",
    "resume_download": "Downloaded résumé",
    "resume_view": "Opened résumé",
    "project_click": "Opened project link",
    "project_view": "Looked at project",
    "case_open": "Expanded case study",
    "link_click": "Clicked link",
    "contact": "Contact desk",
    "chat_open": "Asked the AI",
    "engage": "Interacted",
}


def ist(ts: Optional[int], with_date: bool = True) -> str:
    if not ts:
        return "—"
    fmt = "%d %b %Y, %I:%M %p" if with_date else "%I:%M %p"
    return time.strftime(fmt, time.gmtime(int(ts) + IST_OFFSET)).replace(" 0", " ").lstrip("0") + " IST"


def location(row: dict[str, Any]) -> str:
    country = COUNTRIES.get((row.get("country") or "").upper(), row.get("country") or "")
    parts = [row.get("city") or "", row.get("region") or "", country]
    text = ", ".join(p for p in parts if p)
    return text or "Unknown location"


def duration(seconds: Any) -> str:
    seconds = int(seconds or 0)
    if seconds < 60:
        return f"{seconds}s"
    minutes, sec = divmod(seconds, 60)
    if minutes < 60:
        return f"{minutes}m {sec:02d}s"
    hours, minutes = divmod(minutes, 60)
    return f"{hours}h {minutes:02d}m"


def device(row: dict[str, Any]) -> str:
    browser = row.get("browser") or "Unknown browser"
    if row.get("browser_version"):
        browser += f" {row['browser_version']}"
    return f"{row.get('device') or 'Unknown'} · {row.get('os') or 'Unknown OS'} · {browser}"


# -- email layout ---------------------------------------------------------------

_E = html.escape


def _layout(eyebrow: str, title: str, intro: str, body: str, dashboard_url: str) -> str:
    """Table-based, inline-styled: renders the same in Gmail, Outlook and phones."""
    button = (
        f'<a href="{_E(dashboard_url)}" style="display:inline-block;background:#14192b;color:#ffffff;'
        'text-decoration:none;font-weight:600;font-size:13px;padding:11px 18px;border-radius:8px">'
        "Open the dashboard</a>"
        if dashboard_url
        else ""
    )
    return f"""<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f5f8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f8;padding:28px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e7ee;border-radius:12px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14192b">
<tr><td style="padding:26px 28px 6px">
<div style="font:600 11px/1 ui-monospace,Consolas,monospace;letter-spacing:.14em;text-transform:uppercase;color:#b4692a">{_E(eyebrow)}</div>
<h1 style="margin:12px 0 6px;font-size:21px;line-height:1.25;font-weight:700">{_E(title)}</h1>
<p style="margin:0;color:#5d6678;font-size:14px;line-height:1.5">{_E(intro)}</p>
</td></tr>
<tr><td style="padding:14px 28px 4px">{body}</td></tr>
<tr><td style="padding:18px 28px 26px">{button}
<p style="margin:18px 0 0;color:#8a93a6;font-size:11px;line-height:1.5">Approximate location from IP geolocation; visitors are anonymous.
Sent by your portfolio's analytics. Reply-free notification.</p>
</td></tr>
</table></td></tr></table></body></html>"""


def _rows(pairs: list[tuple[str, str]]) -> str:
    cells = "".join(
        f'<tr><td style="padding:8px 0;border-bottom:1px solid #eef0f4;color:#6b7488;font-size:12px;width:38%;vertical-align:top">{_E(k)}</td>'
        f'<td style="padding:8px 0;border-bottom:1px solid #eef0f4;font-size:13px;vertical-align:top">{_E(v)}</td></tr>'
        for k, v in pairs
    )
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{cells}</table>'


def _list(title: str, items: list[tuple[str, str]]) -> str:
    if not items:
        return ""
    rows = "".join(
        f'<tr><td style="padding:6px 0;font-size:13px">{_E(a)}</td>'
        f'<td align="right" style="padding:6px 0;font-size:13px;color:#14192b;font-variant-numeric:tabular-nums">{_E(b)}</td></tr>'
        for a, b in items
    )
    return (
        f'<h2 style="margin:20px 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b7488">{_E(title)}</h2>'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table>'
    )


def _text(title: str, pairs: list[tuple[str, str]], sections: list[tuple[str, list[tuple[str, str]]]], url: str) -> str:
    lines = [title, "=" * len(title), ""]
    lines += [f"{k}: {v}" for k, v in pairs]
    for heading, items in sections:
        if items:
            lines += ["", heading, *[f"  - {a}  {b}" for a, b in items]]
    if url:
        lines += ["", f"Dashboard: {url}"]
    return "\n".join(lines)


def _activity(rows: list[dict[str, Any]]) -> list[tuple[str, str]]:
    items = []
    for row in rows:
        what = EVENT_LABELS.get(row.get("type", ""), row.get("type", ""))
        detail = row.get("label") or row.get("page") or ""
        items.append((f"{what}: {detail}" if detail else what, ist(row.get("ts"), with_date=False)))
    return items


class Notifier:
    def __init__(self, store: AnalyticsStore, mailer: SMTPMailer, settings: Settings) -> None:
        self.store = store
        self.mailer = mailer
        self.settings = settings

    # -- visitor alerts ------------------------------------------------------------

    def visitor_alert_email(self, kind: str, session: dict[str, Any], activity: list[dict[str, Any]]) -> tuple[str, str, str]:
        where = location(session)
        headline = {
            "new": f"New visitor from {where}",
            "returning": f"Returning visitor from {where}",
            "resume": f"Résumé downloaded — visitor from {where}",
        }[kind]
        intro = {
            "new": "Someone new is spending time on your portfolio.",
            "returning": "A visitor who has been here before is back.",
            "resume": "A visitor just downloaded your résumé.",
        }[kind]
        source = session.get("referrer_source") or "Direct"
        if session.get("referrer_host") and session["referrer_host"].lower() not in source.lower():
            source += f" ({session['referrer_host']})"
        pairs = [
            ("Approximate location", where),
            ("Device", device(session)),
            ("Came from", source),
            ("Landing page", session.get("landing_page") or "/"),
            ("Started", ist(session.get("started_at"))),
            ("Time on site so far", duration(session.get("duration_s"))),
            ("Pages viewed", str(session.get("page_views") or 0)),
            ("Visitor", "Returning" if session.get("is_returning") else "First visit"),
            ("Language · time zone", " · ".join(x for x in (session.get("language"), session.get("timezone")) if x) or "—"),
        ]
        items = _activity(activity)
        body = _rows(pairs) + _list("Session activity", items)
        url = self.settings.dashboard_url
        subject = f"[Portfolio] {headline}"
        return (
            subject,
            _layout("Visitor alert", headline, intro, body, url),
            _text(headline, pairs, [("Session activity", items)], url),
        )

    def handle(self, result: IngestResult) -> None:
        """Send whatever alerts an ingest asked for. Never raises."""
        if not result.alerts or not self.mailer.configured:
            return
        session = result.session
        day = _ist_day(int(time.time()))
        for kind in result.alerts:
            bit = ALERT_RESUME if kind == "resume" else ALERT_VISIT
            key = {
                "new": f"new:{session['visitor_id']}",
                "returning": f"returning:{session['visitor_id']}:{day}",
                "resume": f"resume:{session['visitor_id']}:{day}",
            }[kind]
            try:
                self._alert(kind, key, bit, session)
            except Exception:  # noqa: BLE001 — an email must never break tracking
                logger.exception("Visitor alert %s failed", kind)

    def _alert(self, kind: str, key: str, bit: int, session: dict[str, Any]) -> None:
        activity = self.store.session_activity(session["session_id"])
        subject, body_html, body_text = self.visitor_alert_email(kind, session, activity)
        email_id = self.store.claim_email(key, kind, subject, session["session_id"])
        self.store.mark_alerted(session["session_id"], bit)
        if email_id is None:
            logger.info("Alert %s already sent — skipped", key)
            return
        cap = self.settings.analytics_alert_max_per_hour
        if cap and self.store.alerts_sent_since(int(time.time()) - 3600) >= cap:
            self.store.finish_email(email_id, "suppressed", 0, "hourly alert limit reached")
            logger.info("Alert %s suppressed by the hourly limit", key)
            return
        result = self.mailer.send(subject, body_html, body_text)
        self.store.finish_email(email_id, "sent" if result.ok else "failed", result.attempts, result.error)

    # -- daily summary -----------------------------------------------------------------

    def daily_summary(self, day: Optional[str] = None, force: bool = False) -> dict[str, Any]:
        """Email the summary for an IST day (default: yesterday)."""
        if day is None:
            day = _ist_day(int(time.time()) - 86400)
        start, end = ist_day_bounds(day)
        data = self.store.overview(start, end, self.settings.analytics_live_window_seconds)
        notable = self.store.notable_sessions(start, end)
        t = data["totals"]

        pairs = [
            ("Visits", str(t["visits"])),
            ("Unique visitors", str(t["visitors"])),
            ("New · returning", f"{t['new_visitors']} · {t['returning_visitors']}"),
            ("Page views", str(t["pageviews"])),
            ("Average visit", duration(t["avg_duration_s"])),
        ]
        downloads = sum(r["n"] for r in data["resume"] if r["type"] == "resume_download")
        pairs.append(("Résumé downloads", str(downloads)))
        suppressed = sum(r["n"] for r in data["emails"] if r["status"] == "suppressed")
        if suppressed:
            pairs.append(("Alerts held back (rate limit)", str(suppressed)))

        sections = [
            ("Top sources", [(r["name"] or "Direct", str(r["visits"])) for r in data["sources"][:6]]),
            ("Top locations", [(location(r), str(r["visits"])) for r in data["cities"][:6]]),
            ("Top pages", [(r["page"], str(r["views"])) for r in data["pages"][:6]]),
            (
                "Projects",
                [(r["label"], f"{r['clicks']} clicks · {r['views']} views") for r in data["projects"][:6]],
            ),
            (
                "Most engaged visits",
                [
                    (
                        f"{location(s)} · {s['device'] or '—'} · via {s['referrer_source'] or 'Direct'}",
                        f"{duration(s['duration_s'])} · {s['page_views']} pages",
                    )
                    for s in notable[:8]
                ],
            ),
        ]
        title = f"Portfolio visitors — {time.strftime('%d %b %Y', time.strptime(day, '%Y-%m-%d'))}"
        intro = (
            "No visits were recorded on this day."
            if not t["visits"]
            else f"{t['visitors']} unique visitor{'s' if t['visitors'] != 1 else ''} across {t['visits']} visit{'s' if t['visits'] != 1 else ''}."
        )
        body = _rows(pairs) + "".join(_list(h, items) for h, items in sections)
        url = self.settings.dashboard_url
        subject = f"[Portfolio] Daily summary · {day} · {t['visitors']} visitors"

        key = f"summary:{day}" if not force else f"summary:{day}:manual:{int(time.time())}"
        email_id = self.store.claim_email(key, "summary", subject)
        if email_id is None:
            return {"day": day, "status": "already-sent"}
        result = self.mailer.send(subject, _layout("Daily summary", title, intro, body, url), _text(title, pairs, sections, url))
        self.store.finish_email(email_id, "sent" if result.ok else "failed", result.attempts, result.error)
        return {"day": day, "status": "sent" if result.ok else "failed", "error": result.error, "visits": t["visits"]}

    # -- test ------------------------------------------------------------------------

    def send_test(self) -> SendResult:
        title = "SMTP is working"
        pairs = [
            ("Sent at", ist(int(time.time()))),
            ("SMTP host", self.settings.smtp_host),
            ("Port · security", f"{self.settings.smtp_port} · {'implicit TLS' if self.settings.smtp_port == 465 else 'STARTTLS' if (self.settings.smtp_use_tls or self.settings.smtp_port == 587) else 'none'}"),
        ]
        subject = "[Portfolio] Test email from your analytics"
        result = self.mailer.send(
            subject,
            _layout("Test", title, "Visitor alerts and the daily summary will arrive like this.", _rows(pairs), self.settings.dashboard_url),
            _text(title, pairs, [], self.settings.dashboard_url),
        )
        try:
            email_id = self.store.claim_email(f"test:{time.time_ns()}", "test", subject)
            if email_id is not None:
                self.store.finish_email(email_id, "sent" if result.ok else "failed", result.attempts, result.error)
        except Exception:  # noqa: BLE001 — logging the test is best-effort
            logger.exception("Could not log the test email")
        return result
