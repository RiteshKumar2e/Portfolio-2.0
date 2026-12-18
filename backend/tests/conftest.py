"""Test setup: a fake Turso that runs the same SQL on SQLite, and a fake SMTP.

The app reads its environment at import time, so every variable that would
otherwise come from backend/.env (real Turso and SMTP credentials) is pinned
here first; load_dotenv never overrides a variable that is already set.
"""

import os
import sqlite3
import tempfile
from typing import Any, Sequence

import pytest

_TMP = tempfile.mkdtemp(prefix="analytics-tests-")
for key, value in {
    "TURSO_DATABASE_URL": "",
    "TURSO_AUTH_TOKEN": "",
    "ADMIN_TOKEN": "test-admin-token-0123456789",
    "CRON_SECRET": "test-cron-secret",
    "SMTP_HOST": "smtp.test.local",
    "SMTP_PORT": "587",
    "SMTP_USERNAME": "mailer@test.local",
    "SMTP_PASSWORD": "super-secret-password",
    "SMTP_FROM_EMAIL": "mailer@test.local",
    "VISITOR_ALERT_EMAIL": "owner@test.local",
    "SMTP_USE_TLS": "true",
    "GROQ_API_KEY": "",
    "GEMINI_API_KEY": "",
    "GEO_LOOKUP_ENABLED": "false",
    "CHAT_LOG_PATH": os.path.join(_TMP, "chat_log.jsonl"),
    "ANALYTICS_ENABLED": "true",
    "ANALYTICS_EMAIL_EVENTS": "visit,section,click",
    "ANALYTICS_EMAIL_MAX_PER_HOUR": "150",
    "ANALYTICS_EMAIL_MAX_PER_SESSION": "60",
    "ANALYTICS_DASHBOARD_URL": "https://riteshkr.info/analytics.html",
    "ALLOWED_ORIGINS": "https://riteshkr.info,https://www.riteshkr.info,http://localhost:3000",
}.items():
    os.environ[key] = value

from app.turso import TursoError  # noqa: E402


class FakeTurso:
    """Same interface as TursoClient, backed by an in-memory SQLite database.

    Test-only: production code has no such fallback.
    """

    enabled = True

    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row

    def execute(self, sql: str, args: Sequence[Any] = ()) -> list[dict[str, Any]]:
        return self.batch([(sql, args)])[0]

    def batch(self, statements) -> list[list[dict[str, Any]]]:
        out = []
        try:
            for sql, args in statements:
                cursor = self.db.execute(sql, tuple(args))
                out.append([dict(row) for row in cursor.fetchall()] if cursor.description else [])
        except sqlite3.Error as exc:
            raise TursoError(str(exc)) from exc
        return out

    def close(self) -> None:
        pass


class FakeSMTP:
    """Stands in for smtplib.SMTP; records what a real server would receive."""

    instances: list["FakeSMTP"] = []
    fail_times = 0
    fail_with: Exception | None = None
    refuse = False  # accept the session but refuse the recipient

    def __init__(self, host, port, timeout=None, context=None):
        self.host, self.port = host, port
        self.calls: list[str] = []
        self.sent: list[Any] = []
        FakeSMTP.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def ehlo(self):
        self.calls.append("ehlo")

    def starttls(self, context=None):
        self.calls.append("starttls")

    def login(self, user, password):
        self.calls.append(f"login:{user}")

    def send_message(self, message):
        if FakeSMTP.fail_times > 0:
            FakeSMTP.fail_times -= 1
            raise FakeSMTP.fail_with or ConnectionResetError("dropped")
        if FakeSMTP.refuse:
            return {message["To"]: (550, b"no such user")}
        self.calls.append("send")
        self.sent.append(message)
        return {}

    def quit(self):
        self.calls.append("quit")

    def close(self):
        pass


@pytest.fixture
def smtp(monkeypatch):
    import smtplib

    FakeSMTP.instances = []
    FakeSMTP.fail_times = 0
    FakeSMTP.fail_with = None
    FakeSMTP.refuse = False
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSMTP)
    monkeypatch.setattr("app.analytics.mailer.time.sleep", lambda _s: None)
    return FakeSMTP


def sent_messages() -> list[Any]:
    return [m for inst in FakeSMTP.instances for m in inst.sent]


@pytest.fixture
def app_env(smtp):
    """The real FastAPI app, its analytics wired to a fresh fake database."""
    from fastapi.testclient import TestClient

    from app import main
    from app.analytics import routes

    fake = FakeTurso()
    routes.configure(main.settings, fake, None)
    routes.state.store.ready()
    routes._hits.clear()
    routes._last_retry[0] = float("inf")  # sweeps run only when a test asks
    routes._logins._failures.clear()
    routes._tests._failures.clear()
    client = TestClient(main.app)
    yield client, fake, routes.state
    client.close()


ADMIN = {"X-Admin-Token": "test-admin-token-0123456789"}
CHROME = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)
