"""Shared usage limits for Ask AI, kept in Turso.

The older in-process limiter (main.rate_limit) counts per serverless instance,
so on Vercel every warm instance had its own budget. These counters live in the
hosted Turso database, so every instance sees the same numbers:

  * per visitor, per minute    stops bursts (scripted or accidental)
  * per visitor, per day       a generous allowance for a real recruiter
  * everyone, per day          protects the free Groq and Gemini quotas

A "visitor" is the anonymous browser id the site already sends, or, without
one, the network address. Both are hashed before they are used as keys, so the
table never holds an IP address or an id in readable form.

If Turso is not configured or does not answer, requests are allowed (and the
failure is logged): a database hiccup must not take the chat down, and the
in-process limiter still applies.
"""

import hashlib
import logging
import threading
import time
from dataclasses import dataclass
from typing import Optional

from .config import Settings
from .turso import TursoClient, TursoError

logger = logging.getLogger("ai-portfolio.ai_guard")

_SCHEMA = (
    "CREATE TABLE IF NOT EXISTS ai_usage ("
    " bucket TEXT PRIMARY KEY,"
    " count INTEGER NOT NULL,"
    " expires_at INTEGER NOT NULL)"
)
_BUMP = (
    "INSERT INTO ai_usage (bucket, count, expires_at) VALUES (?, 1, ?) "
    "ON CONFLICT(bucket) DO UPDATE SET count = count + 1 RETURNING count"
)
CLEANUP_EVERY = 600  # seconds between sweeps of expired counters, per instance


@dataclass
class Verdict:
    allowed: bool
    message: str = ""
    retry_after: int = 0


class UsageLimiter:
    def __init__(self, turso: TursoClient, settings: Settings, salt: str = "") -> None:
        self.turso = turso
        self.settings = settings
        # A per-deployment salt (the admin token, if set) keeps the hashes from
        # being reversible by someone who only has the table.
        self._salt = salt or "ask-ai-usage"
        self._ready = False
        self._lock = threading.Lock()
        self._last_cleanup = 0.0

    @property
    def enabled(self) -> bool:
        return self.turso.enabled

    def _key(self, kind: str, value: str) -> str:
        digest = hashlib.sha256(f"{self._salt}|{kind}|{value}".encode()).hexdigest()[:24]
        return f"{kind}:{digest}"

    def check(self, visitor_id: str, ip: str, now: Optional[float] = None) -> Verdict:
        """Count this request and say whether it may go to the model."""
        if not self.enabled:
            return Verdict(True)
        now = now or time.time()
        minute = int(now // 60)
        day = int((now + 19800) // 86400)  # Indian day, like the rest of the site
        who = self._key("v", visitor_id) if visitor_id else self._key("ip", ip or "unknown")

        statements: list[tuple[str, tuple]] = []
        with_schema = not self._ready
        if with_schema:
            statements.append((_SCHEMA, ()))
        statements += [
            (_BUMP, (f"{who}:m{minute}", int(now) + 120)),
            (_BUMP, (f"{who}:d{day}", int(now) + 2 * 86400)),
            (_BUMP, (f"all:d{day}", int(now) + 2 * 86400)),
        ]
        cleanup = now - self._last_cleanup > CLEANUP_EVERY
        if cleanup:
            statements.append(("DELETE FROM ai_usage WHERE expires_at < ?", (int(now),)))

        try:
            results = self.turso.batch(statements)
        except TursoError as exc:
            logger.warning("Usage limits unavailable (Turso: %s); allowing this request", exc)
            return Verdict(True)
        with self._lock:
            self._ready = True
            if cleanup:
                self._last_cleanup = now

        offset = 1 if with_schema else 0
        counts = [rows[0]["count"] if rows else 0 for rows in results[offset : offset + 3]]
        per_minute, per_day, total = counts
        s = self.settings
        if s.ai_limit_per_minute and per_minute > s.ai_limit_per_minute:
            wait = 60 - int(now % 60)
            return Verdict(False, f"You're asking faster than I can keep up. Please wait {wait} seconds and try again.", wait)
        if s.ai_limit_per_visitor_day and per_day > s.ai_limit_per_visitor_day:
            return Verdict(
                False,
                "You've reached today's question limit for this chat. Thanks for your interest — "
                "the contact details below reach me directly.",
                3600,
            )
        if s.ai_limit_total_day and total > s.ai_limit_total_day:
            logger.warning("Ask AI daily total of %d reached", s.ai_limit_total_day)
            return Verdict(
                False,
                "The assistant has answered its full allowance for today. Please try again tomorrow, "
                "or use the contact details below.",
                3600,
            )
        return Verdict(True)
