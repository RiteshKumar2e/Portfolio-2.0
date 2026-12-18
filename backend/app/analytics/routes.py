"""HTTP surface of the visitor analytics.

Public (called by every visitor's browser, never returns data):
    POST /api/analytics/collect                  tracking batch (sendBeacon, text/plain JSON)
    POST /api/pulse                              same, under a path ad blockers leave alone

Owner only (Bearer session from /api/admin/session, or X-Admin-Token):
    POST /api/admin/session                      ADMIN_TOKEN -> short-lived dashboard session
    GET  /api/admin/analytics/status             what is configured (no secrets)
    GET  /api/admin/analytics/overview           totals, breakdowns, trends for a date range
    GET  /api/admin/analytics/sessions           searchable, paginated visit records
    GET  /api/admin/analytics/sessions/{id}      one visit's pages and events
    GET  /api/admin/analytics/live               sessions active right now
    GET  /api/admin/analytics/emails             recent notification log
    POST /api/admin/analytics/test-email         send a test email via SMTP
    POST /api/admin/analytics/summary            send a daily summary now

Scheduler (Vercel Cron, `Authorization: Bearer $CRON_SECRET`):
    GET  /api/analytics/cron/daily               yesterday's summary + retention purge
"""

import json
import logging
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import date, timedelta
from typing import Any, Optional
from urllib.parse import unquote, urlsplit

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, Request, Response
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from ..config import Settings
from ..geo import GeoLookup
from ..turso import TursoClient, TursoError
from .auth import LoginThrottle, issue_session, verify_session
from .classify import is_bot
from .mailer import SMTPMailer
from .notify import Notifier
from .store import AnalyticsStore, TrackBatch, ist_day_bounds

logger = logging.getLogger("ai-portfolio.analytics")

router = APIRouter()

MAX_BODY = 32 * 1024
_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class _State:
    settings: Optional[Settings] = None
    store: Optional[AnalyticsStore] = None
    notifier: Optional[Notifier] = None
    geo: Optional[GeoLookup] = None


state = _State()
_hits: dict[str, deque[float]] = defaultdict(deque)
_logins = LoginThrottle()
_tests = LoginThrottle(attempts=5, window=3600)
_last_retry = [0.0]
RETRY_EVERY = 60  # seconds between retry sweeps in one process


def configure(settings: Settings, turso: TursoClient, geo: Optional[GeoLookup] = None) -> None:
    """Wire the router to the app's existing Turso client and settings."""
    hosts = tuple(
        (urlsplit(origin).hostname or "").removeprefix("www.")
        for origin in settings.allowed_origins
        if origin.startswith("http")
    )
    state.settings = settings
    state.store = AnalyticsStore(turso, own_hosts=tuple(h for h in hosts if h))
    state.notifier = Notifier(state.store, SMTPMailer(settings), settings)
    state.geo = geo


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or request.headers.get("x-real-ip", "").strip() or (request.client.host if request.client else "")


def _rate_limited(ip: str, limit: int, window: float = 60) -> bool:
    now = time.monotonic()
    bucket = _hits[ip]
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= limit:
        return True
    bucket.append(now)
    if len(_hits) > 4096:
        for key in [k for k, v in _hits.items() if not v or now - v[-1] > window * 5]:
            _hits.pop(key, None)
    return False


def get_store() -> AnalyticsStore:
    if state.store is None or state.settings is None or not state.settings.analytics_enabled:
        raise HTTPException(status_code=503, detail="Analytics is disabled.")
    if not state.store.enabled:
        raise HTTPException(status_code=503, detail="Analytics needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.")
    return state.store


def require_owner(
    authorization: str = Header(default=""),
    x_admin_token: str = Header(default=""),
) -> None:
    admin = state.settings.admin_token if state.settings else ""
    if not admin:
        raise HTTPException(status_code=503, detail="Owner endpoints are disabled (ADMIN_TOKEN not set).")
    bearer = authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
    if bearer and verify_session(admin, bearer):
        return
    if x_admin_token and secrets.compare_digest(x_admin_token, admin):
        return
    raise HTTPException(status_code=401, detail="Sign in again: the session is missing or has expired.")


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


def _range(start: str, end: str) -> tuple[int, int]:
    """Inclusive IST dates -> [start, end) Unix seconds. Defaults to the last 30 days."""
    today_ist = time.strftime("%Y-%m-%d", time.gmtime(time.time() + 19800))
    end = end or today_ist
    start = start or (date.fromisoformat(end) - timedelta(days=29)).isoformat()
    if not (_DAY.match(start) and _DAY.match(end)):
        raise HTTPException(status_code=422, detail="Dates must look like 2026-12-18.")
    try:
        first, last = date.fromisoformat(start), date.fromisoformat(end)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Not a real date.") from exc
    if first > last:
        raise HTTPException(status_code=422, detail="The start date is after the end date.")
    if (last - first).days > 731:
        raise HTTPException(status_code=422, detail="Choose a range of two years or less.")
    return ist_day_bounds(start)[0], ist_day_bounds(end)[1]


async def _run(fn, *args, **kwargs):
    try:
        return await run_in_threadpool(fn, *args, **kwargs)
    except TursoError as exc:
        logger.error("Analytics query failed: %s", exc)
        raise HTTPException(status_code=502, detail="The analytics database did not answer. Try again.") from exc


# -- public: tracking -------------------------------------------------------------


@router.post("/api/analytics/collect", status_code=204, include_in_schema=False)
@router.post("/api/pulse", status_code=204, include_in_schema=False)
async def collect(request: Request) -> Response:
    """Answers 204 to the page; problems are logged and kept in the email log.

    Emails are sent before the response, not in a background task: on a
    serverless platform work after the response may be frozen, and sendBeacon
    never waits for the answer anyway.
    """
    settings, store = state.settings, state.store
    done = Response(status_code=204)
    if not settings or not store or not settings.analytics_enabled or not store.enabled:
        logger.warning("Tracking batch ignored: analytics disabled or Turso not configured")
        return done
    if request.headers.get("sec-gpc") == "1" or request.headers.get("dnt") == "1":
        logger.info("Tracking batch ignored: browser sent Global Privacy Control / Do Not Track")
        return done

    agent = request.headers.get("user-agent", "")[:400]
    if is_bot(agent):
        logger.info("Tracking batch ignored: bot user agent %r", agent[:80])
        return done
    ip = _client_ip(request)
    if _rate_limited(ip, settings.analytics_rate_limit):
        logger.warning("Tracking rate limit hit (%d/min from one address)", settings.analytics_rate_limit)
        return Response(status_code=429)

    raw = await request.body()
    if len(raw) > MAX_BODY:
        return Response(status_code=413)
    try:
        batch = TrackBatch.model_validate(json.loads(raw or b"{}"))
    except (json.JSONDecodeError, UnicodeDecodeError, ValidationError) as exc:
        logger.warning("Malformed tracking batch: %s", str(exc)[:200])
        return Response(status_code=400)
    if batch.webdriver:
        logger.info("Tracking batch ignored: automated browser (navigator.webdriver)")
        return done

    headers = request.headers
    geo = {
        "country": headers.get("x-vercel-ip-country") or headers.get("cf-ipcountry") or "",
        "region": unquote(headers.get("x-vercel-ip-country-region", "")),
        "city": unquote(headers.get("x-vercel-ip-city", "")),
    }
    if not geo["country"] and state.geo is not None and state.geo.enabled:
        found = await state.geo.lookup(ip)  # the IP is used for this lookup only, never stored
        geo = {"country": found.get("country", ""), "region": found.get("region", ""), "city": found.get("city", "")}

    try:
        result = await run_in_threadpool(
            store.ingest, batch, agent, geo, tuple(settings.analytics_alerts)
        )
    except Exception:  # noqa: BLE001 — analytics must never break the site
        logger.exception("Could not record a tracking batch in Turso")
        return done
    notifier = state.notifier
    if notifier is None:
        return done
    if result.notices:
        outcomes = await run_in_threadpool(notifier.handle, result)
        for outcome in outcomes:
            if outcome["status"] not in ("sent", "duplicate"):
                logger.warning("Visitor email %s: %s %s", outcome["key"], outcome["status"], outcome.get("error", ""))
    if time.monotonic() - _last_retry[0] > RETRY_EVERY:
        _last_retry[0] = time.monotonic()
        try:
            await run_in_threadpool(notifier.retry_failed)
        except Exception:  # noqa: BLE001
            logger.exception("Email retry sweep failed")
    return done


# -- owner: sign-in --------------------------------------------------------------------


@router.post("/api/admin/session")
async def sign_in(request: Request, response: Response, payload: dict = Body(...)) -> dict:
    _no_store(response)
    admin = state.settings.admin_token if state.settings else ""
    if not admin:
        raise HTTPException(status_code=503, detail="Owner endpoints are disabled (ADMIN_TOKEN not set).")
    who = _client_ip(request) or "unknown"
    if _logins.blocked(who):
        raise HTTPException(status_code=429, detail="Too many attempts. Wait 15 minutes.")
    supplied = str(payload.get("token", ""))[:500]
    if not supplied or not secrets.compare_digest(supplied, admin):
        _logins.fail(who)
        raise HTTPException(status_code=401, detail="That token is not right.")
    _logins.reset(who)
    token, expires = issue_session(admin, state.settings.admin_session_hours)
    return {"session": token, "expires_at": expires}


# -- owner: dashboard data ---------------------------------------------------------------

owner = [Depends(require_owner)]


@router.get("/api/admin/analytics/status", dependencies=owner)
async def status(response: Response) -> dict:
    _no_store(response)
    s = state.settings
    return {
        "analytics_enabled": bool(s and s.analytics_enabled),
        "database": bool(state.store and state.store.enabled),
        "smtp_configured": bool(s and s.smtp_configured),
        "alerts": s.analytics_alerts if s else [],
        "alert_max_per_hour": s.analytics_alert_max_per_hour if s else 0,
        "alert_max_per_session": s.analytics_alert_max_per_session if s else 0,
        "smtp_missing": state.notifier.mailer.missing() if state.notifier else "",
        "live_window_seconds": s.analytics_live_window_seconds if s else 0,
        "retention_days": s.analytics_retention_days if s else 0,
        "cron_secret_set": bool(s and s.cron_secret),
    }


@router.get("/api/admin/analytics/overview", dependencies=owner)
async def overview(
    response: Response,
    start: str = Query(default="", max_length=10),
    end: str = Query(default="", max_length=10),
    store: AnalyticsStore = Depends(get_store),
) -> dict:
    _no_store(response)
    first, last = _range(start, end)
    return await _run(store.overview, first, last, state.settings.analytics_live_window_seconds)


@router.get("/api/admin/analytics/sessions", dependencies=owner)
async def sessions(
    response: Response,
    start: str = Query(default="", max_length=10),
    end: str = Query(default="", max_length=10),
    search: str = Query(default="", max_length=100),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=100000),
    store: AnalyticsStore = Depends(get_store),
) -> dict:
    _no_store(response)
    first, last = _range(start, end)
    rows, total = await _run(store.sessions, first, last, search, limit, offset)
    cutoff = int(time.time()) - state.settings.analytics_live_window_seconds
    for row in rows:
        row["live"] = row["ended_at"] is None and row["last_seen_at"] >= cutoff
    return {"entries": rows, "total": total, "limit": limit, "offset": offset}


@router.get("/api/admin/analytics/sessions/{session_id}", dependencies=owner)
async def session_detail(session_id: str, response: Response, store: AnalyticsStore = Depends(get_store)) -> dict:
    _no_store(response)
    if not re.match(r"^s-[A-Za-z0-9]{8,32}$", session_id):
        raise HTTPException(status_code=404, detail="No such visit.")
    detail = await _run(store.session_detail, session_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="No such visit.")
    return detail


@router.get("/api/admin/analytics/live", dependencies=owner)
async def live(response: Response, store: AnalyticsStore = Depends(get_store)) -> dict:
    _no_store(response)
    window = state.settings.analytics_live_window_seconds
    rows = await _run(store.live, window)
    return {"sessions": rows, "window_seconds": window, "now": int(time.time())}


@router.get("/api/admin/analytics/emails", dependencies=owner)
async def emails(response: Response, store: AnalyticsStore = Depends(get_store)) -> dict:
    _no_store(response)
    return {"entries": await _run(store.email_log, 30)}


@router.post("/api/admin/analytics/test-email", dependencies=owner)
async def test_email(request: Request, response: Response, store: AnalyticsStore = Depends(get_store)) -> dict:
    _no_store(response)
    if not state.settings.smtp_configured:
        raise HTTPException(status_code=503, detail="SMTP is not configured on the backend.")
    who = _client_ip(request) or "unknown"
    if _tests.blocked(who):
        raise HTTPException(status_code=429, detail="Five test emails an hour is the limit.")
    _tests.fail(who)  # counts every attempt, successful or not
    result = await run_in_threadpool(state.notifier.send_test)
    if not result.ok:
        raise HTTPException(status_code=502, detail=f"The email was not sent: {result.error}.")
    return {"status": "sent", "to": _mask(state.settings.visitor_alert_email), "attempts": result.attempts}


@router.post("/api/admin/analytics/summary", dependencies=owner)
async def send_summary(
    response: Response,
    day: str = Query(default="", max_length=10),
    store: AnalyticsStore = Depends(get_store),
) -> dict:
    _no_store(response)
    if day and not _DAY.match(day):
        raise HTTPException(status_code=422, detail="Dates must look like 2026-12-18.")
    if not state.settings.smtp_configured:
        raise HTTPException(status_code=503, detail="SMTP is not configured on the backend.")
    return await _run(state.notifier.daily_summary, day or None, True)


# -- scheduler ---------------------------------------------------------------------------


@router.get("/api/analytics/cron/daily", include_in_schema=False)
async def cron_daily(
    authorization: str = Header(default=""),
    x_admin_token: str = Header(default=""),
    store: AnalyticsStore = Depends(get_store),
) -> dict[str, Any]:
    settings = state.settings
    bearer = authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
    allowed = (settings.cron_secret and bearer and secrets.compare_digest(bearer, settings.cron_secret)) or (
        settings.admin_token and x_admin_token and secrets.compare_digest(x_admin_token, settings.admin_token)
    )
    if not allowed:
        raise HTTPException(status_code=401, detail="Unauthorized.")
    outcome: dict[str, Any] = {}
    if settings.smtp_configured:
        outcome["summary"] = await _run(state.notifier.daily_summary)
        outcome["retried"] = await _run(state.notifier.retry_failed, 50)
    await _run(store.purge, settings.analytics_retention_days)
    outcome["purged_before_days"] = settings.analytics_retention_days
    return outcome


def _mask(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:2]}***@{domain}" if domain else "***"
