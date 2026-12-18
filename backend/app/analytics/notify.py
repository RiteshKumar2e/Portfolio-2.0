"""Real-time event emails, the daily summary, and email retries.

Every page load, first view of a section, and meaningful click gets its own
email, sent while the tracking request is still open (no background task that
a serverless platform could freeze). The flow for each one:

  1. claim a row in analytics_email_log as 'pending' under a dedupe key with a
     UNIQUE index, so a beacon delivered twice, or two instances racing, send
     one email:
        event:<event id>            a page load or a click
        section:<session>:<page>    first view of a section in a visit
        summary:<day>               one daily summary per day
  2. send it over SMTP (one connection for the whole batch);
  3. record what happened: 'sent' only once the SMTP server accepted it,
     'failed' (temporary, retried later with the stored body), 'error'
     (permanent: fix the setting named in the error), or 'rate_limited'
     (a flood guard tripped; the reason is in the row, nothing is dropped
     silently).
"""

import html
import json
import logging
import time
from typing import Any, Optional
from urllib.parse import urlsplit

from ..config import Settings
from .mailer import SendResult, SMTPMailer
from .store import IST_OFFSET, AnalyticsStore, IngestResult, _ist_day, ist_day_bounds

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


UNAVAILABLE = "unavailable"

SECTION_NAMES = {
    "home": "Home", "work": "Work", "ask": "Ask AI", "projects": "Projects", "skills": "Skills",
    "experience": "Experience", "achievements": "Achievements", "contact": "Contact", "about": "About",
}

# Outbound hosts worth naming in a subject line: "Someone Clicked GitHub".
KNOWN_SITES = {
    "github.com": "GitHub", "linkedin.com": "LinkedIn", "lnkd.in": "LinkedIn", "x.com": "X (Twitter)",
    "twitter.com": "X (Twitter)", "leetcode.com": "LeetCode", "kaggle.com": "Kaggle", "medium.com": "Medium",
    "youtube.com": "YouTube", "instagram.com": "Instagram", "huggingface.co": "Hugging Face",
    "devfolio.co": "Devfolio", "unstop.com": "Unstop", "codeforces.com": "Codeforces",
    "codechef.com": "CodeChef", "vercel.app": "a Vercel app",
}

MAX_RETRY_ATTEMPTS = 6


def exact_time(ts: Optional[int]) -> str:
    """'18 Dec 2026, 3:04:05 PM IST (UTC+05:30) · 2026-12-18 09:34:05 UTC'"""
    if not ts:
        return UNAVAILABLE
    local = time.strftime("%d %b %Y, %I:%M:%S %p", time.gmtime(int(ts) + IST_OFFSET)).lstrip("0").replace(", 0", ", ")
    utc = time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(int(ts)))
    return f"{local} IST (UTC+05:30) · {utc} UTC"


def _site_name(target: str) -> str:
    host = target.split("/")[0].lower()
    for known, name in KNOWN_SITES.items():
        if host == known or host.endswith("." + known):
            return name
    return ""


def _page_title(page: str) -> str:
    section = page.partition("#")[2]
    return SECTION_NAMES.get(section, section.replace("-", " ").title()) if section else "Home"


def ist(ts: Optional[int], with_date: bool = True) -> str:
    if not ts:
        return "—"
    fmt = "%d %b %Y, %I:%M %p" if with_date else "%I:%M %p"
    return time.strftime(fmt, time.gmtime(int(ts) + IST_OFFSET)).replace(" 0", " ").lstrip("0") + " IST"


def location(row: dict[str, Any]) -> str:
    country = COUNTRIES.get((row.get("country") or "").upper(), row.get("country") or "")
    parts = [row.get("city") or "", row.get("region") or "", country]
    text = ", ".join(p for p in parts if p)
    return text or "Unknown location (no geolocation for this request)"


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

    # -- real-time event emails ------------------------------------------------------

    @property
    def site(self) -> str:
        return (urlsplit(self.settings.dashboard_url).hostname or "portfolio").removeprefix("www.")

    def headline(self, kind: str, event: dict[str, Any], session: dict[str, Any]) -> str:
        label = event.get("label") or event.get("text") or ""
        if kind == "visit":
            if event.get("nav") == "reload":
                return "Page Refreshed"
            if event.get("nav") == "back_forward":
                return "Visitor Came Back To The Page"
            if session.get("new_session"):
                return "Returning Visitor" if session.get("is_returning") else "New Visitor"
            return "Page Opened Again"
        if kind == "section":
            return f"Viewed {_page_title(event.get('page', ''))} Section"
        etype, target = event.get("type"), event.get("target", "")
        site = _site_name(target)
        if etype == "resume_download":
            return f"Resume Downloaded ({label})" if label and label != "Résumé" else "Resume Downloaded"
        if etype == "resume_view":
            return "Resume Opened"
        if etype == "project_click":
            return f"Someone Opened {label} on {site}" if site else f"Project Link Clicked - {label}"
        if etype == "case_open":
            return f"Project Case Study Opened - {label}"
        if etype == "contact":
            if target == "mailto" or label == "Email link":
                return "Someone Clicked Email"
            if label == "Phone link":
                return "Someone Clicked Phone"
            return f"Contact Clicked - {label}"
        if etype == "chat_open":
            return "Someone Asked The AI"
        if etype == "nav_click":
            return f"Menu Clicked - {label}"
        if etype == "link_click":
            return f"Someone Clicked {site}" if site else f"External Link Clicked - {target.split('/')[0] or label}"
        return f"Button Clicked - {label}" if label else "Button Clicked"

    def event_email(self, kind: str, event: dict[str, Any], session: dict[str, Any], now: int) -> tuple[str, str, str]:
        headline = self.headline(kind, event, session)
        subject = f"[PORTFOLIO ALERT] {headline} - {self.site}"

        def value(text: Any) -> str:
            text = str(text or "").strip()
            return text or UNAVAILABLE

        def url(page: str) -> str:
            if not page:
                return UNAVAILABLE
            return f"https://{self.site}{page}" if page.startswith("/") else page

        source = session.get("referrer_source") or "Direct"
        if session.get("referrer_host") and session["referrer_host"].lower() not in source.lower():
            source += f" ({session['referrer_host']})"
        utm = " / ".join(x for x in (session.get("utm_source"), session.get("utm_medium"), session.get("utm_campaign")) if x)
        browser = " ".join(x for x in (session.get("browser"), session.get("browser_version")) if x)
        geo = location(session)
        started = session.get("started_at") or now
        pairs = [
            ("Event", headline),
            ("Event type", {"visit": "page load", "section": "section view"}.get(kind, f"click · {event.get('type')}")),
            ("Time", exact_time(event.get("ts") or now)),
            ("Visitor's time zone", value(session.get("timezone"))),
            ("Approximate location", geo if not geo.startswith("Unknown") else UNAVAILABLE),
            ("Browser", value(browser)),
            ("Operating system", value(session.get("os"))),
            ("Device", value(session.get("device")) + (f" · {session['screen']}" if session.get("screen") else "")),
            ("Referrer / source", source + (f" · utm {utm}" if utm else "")),
            ("Current page", url(event.get("page") or session.get("current_page") or "")),
            ("Previous page", url(event.get("prev_page", "")) if event.get("prev_page") else UNAVAILABLE),
        ]
        if kind == "visit":
            pairs.append(("Load type", value(event.get("nav")).replace("_", "/")))
        if kind == "click":
            target = event.get("target", "")
            destination = target if target in ("mailto", "") else (url(target) if target.startswith("/") else f"https://{target}")
            pairs += [
                ("Clicked element", value(event.get("text") or event.get("label"))),
                ("Element type", value(event.get("element"))),
                ("Destination", "email link (address not recorded)" if target == "mailto" else value(destination if target else "")),
            ]
        pairs += [
            ("Visitor", "Returning visitor" if session.get("is_returning") else "First-time visitor"),
            ("Visitor ID (anonymous)", value(session.get("visitor_id"))),
            ("Session ID", value(session.get("session_id"))),
            ("Session duration so far", duration(max(0, int(event.get("ts") or now) - int(started)))),
            ("Pages · clicks this visit", f"{session.get('page_views') or 0} · {session.get('events') or 0}"),
            ("Language", value(session.get("language"))),
        ]
        intro = f"{headline} on {self.site}."
        body = _rows(pairs)
        dashboard = self.settings.dashboard_url
        return subject, _layout("Portfolio alert", headline, intro, body, dashboard), _text(headline, pairs, [], dashboard)

    def handle(self, result: IngestResult, now: Optional[int] = None) -> list[dict[str, Any]]:
        """Email every notice in an ingest result. Returns one outcome per notice.

        Never raises: a failure is recorded on the email's row (and logged) so
        it is visible in the dashboard, and temporary failures are retried."""
        outcomes: list[dict[str, Any]] = []
        if not result.notices:
            return outcomes
        if not self.mailer.configured:
            logger.error("Visitor emails are on but %s", self.mailer.missing())
            return [{"key": n["key"], "status": "error", "error": self.mailer.missing()} for n in result.notices]
        now = int(now or time.time())
        session = result.session
        try:
            sent_session = self.store.alerts_sent_since(0, session["session_id"])
            sent_hour = self.store.alerts_sent_since(now - 3600)
        except Exception:  # noqa: BLE001
            logger.exception("Could not read the email counters; sending anyway")
            sent_session = sent_hour = 0
        per_session = self.settings.analytics_alert_max_per_session
        per_hour = self.settings.analytics_alert_max_per_hour

        queued: list[tuple[int, str, Any]] = []
        for notice in result.notices:
            try:
                subject, body_html, body_text = self.event_email(notice["kind"], notice["event"], session, now)
                stored = json.dumps({"subject": subject, "html": body_html, "text": body_text})
                email_id = self.store.claim_email(
                    notice["key"], notice["kind"], subject, session["session_id"], stored, notice["event"].get("id", "")
                )
                if email_id is None:
                    outcomes.append({"key": notice["key"], "status": "duplicate"})
                    continue
                reason = ""
                if per_session and sent_session >= per_session:
                    reason = f"this visit already produced {per_session} emails (ANALYTICS_EMAIL_MAX_PER_SESSION)"
                elif per_hour and sent_hour >= per_hour:
                    reason = f"{per_hour} emails in the last hour (ANALYTICS_EMAIL_MAX_PER_HOUR)"
                if reason:
                    self.store.finish_email(email_id, "rate_limited", 0, f"not sent: {reason}")
                    logger.warning("Email %s rate limited: %s", notice["key"], reason)
                    outcomes.append({"key": notice["key"], "status": "rate_limited", "error": reason})
                    continue
                sent_session += 1
                sent_hour += 1
                queued.append((email_id, notice["key"], self.mailer.message(subject, body_html, body_text)))
            except Exception as exc:  # noqa: BLE001
                logger.exception("Could not prepare the email for %s", notice.get("key"))
                outcomes.append({"key": notice.get("key"), "status": "error", "error": str(exc)[:200]})

        if queued:
            results = self.mailer.send_many([m for _, _, m in queued])
            for (email_id, key, _), sent in zip(queued, results):
                status = "sent" if sent.ok else ("error" if sent.permanent else "failed")
                try:
                    self.store.finish_email(email_id, status, sent.attempts, sent.error)
                except Exception:  # noqa: BLE001
                    logger.exception("Email %s was %s but its status could not be saved", key, status)
                outcomes.append({"key": key, "status": status, "error": sent.error})
        return outcomes

    def retry_failed(self, limit: int = 5) -> list[dict[str, Any]]:
        """Re-send emails that failed temporarily or were left 'pending' by a
        function that died mid-send. Uses the email body stored at claim time."""
        if not self.mailer.configured:
            return []
        rows = self.store.retryable_emails(MAX_RETRY_ATTEMPTS, limit=limit)
        leased = []
        for row in rows:
            try:
                body = json.loads(row["body"])
            except (TypeError, ValueError):
                self.store.finish_email(row["id"], "error", row["attempts"], "stored email body is unreadable")
                continue
            if self.store.lease_email(row["id"]):
                leased.append((row, self.mailer.message(body["subject"], body["html"], body["text"])))
        outcomes = []
        if leased:
            results = self.mailer.send_many([m for _, m in leased])
            for (row, _), sent in zip(leased, results):
                attempts = row["attempts"] + sent.attempts
                status = "sent" if sent.ok else ("error" if sent.permanent or attempts >= MAX_RETRY_ATTEMPTS else "failed")
                self.store.finish_email(row["id"], status, attempts, sent.error)
                outcomes.append({"id": row["id"], "status": status, "error": sent.error})
        return outcomes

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
        held = sum(r["n"] for r in data["emails"] if r["status"] in ("suppressed", "rate_limited"))
        if held:
            pairs.append(("Alerts held back (rate limit)", str(held)))
        broken = sum(r["n"] for r in data["emails"] if r["status"] in ("failed", "error"))
        if broken:
            pairs.append(("Alerts that failed to send", f"{broken} (see the dashboard's email log)"))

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
        self.store.finish_email(email_id, "sent" if result.ok else "error", result.attempts, result.error)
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
                self.store.finish_email(email_id, "sent" if result.ok else "error", result.attempts, result.error)
        except Exception:  # noqa: BLE001 — logging the test is best-effort
            logger.exception("Could not log the test email")
        return result
