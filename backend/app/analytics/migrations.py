"""Versioned schema for the visitor analytics tables, applied to Turso.

Each migration is a list of statements that runs once, in order, and is then
recorded in `analytics_migrations`. Statements use IF NOT EXISTS so a migration
interrupted half way can simply be re-run.

Times are stored as integer Unix seconds (UTC). Dates are derived in queries
with SQLite's date functions, shifted to IST, so "a day" means an Indian day.

Run them by hand with:  python -m app.analytics.migrate
They are also applied automatically, once per process, on first use.
"""

import logging
import threading
import time

from ..turso import TursoClient, TursoError

logger = logging.getLogger("ai-portfolio.analytics.migrations")

MIGRATIONS: list[tuple[int, str, list[str]]] = [
    (
        1,
        "visitor analytics: visitors, sessions, page views, events, email log",
        [
            """CREATE TABLE IF NOT EXISTS analytics_visitors (
                visitor_id   TEXT PRIMARY KEY,
                first_seen   INTEGER NOT NULL,
                last_seen    INTEGER NOT NULL,
                sessions     INTEGER NOT NULL DEFAULT 0
            )""",
            """CREATE TABLE IF NOT EXISTS analytics_sessions (
                session_id       TEXT PRIMARY KEY,
                visitor_id       TEXT NOT NULL,
                started_at       INTEGER NOT NULL,
                last_seen_at     INTEGER NOT NULL,
                ended_at         INTEGER,
                duration_s       INTEGER NOT NULL DEFAULT 0,
                is_returning     INTEGER NOT NULL DEFAULT 0,
                landing_page     TEXT NOT NULL DEFAULT '',
                current_page     TEXT NOT NULL DEFAULT '',
                referrer_host    TEXT NOT NULL DEFAULT '',
                referrer_source  TEXT NOT NULL DEFAULT 'Direct',
                utm_source       TEXT NOT NULL DEFAULT '',
                utm_medium       TEXT NOT NULL DEFAULT '',
                utm_campaign     TEXT NOT NULL DEFAULT '',
                country          TEXT NOT NULL DEFAULT '',
                region           TEXT NOT NULL DEFAULT '',
                city             TEXT NOT NULL DEFAULT '',
                browser          TEXT NOT NULL DEFAULT '',
                browser_version  TEXT NOT NULL DEFAULT '',
                os               TEXT NOT NULL DEFAULT '',
                device           TEXT NOT NULL DEFAULT '',
                screen           TEXT NOT NULL DEFAULT '',
                language         TEXT NOT NULL DEFAULT '',
                timezone         TEXT NOT NULL DEFAULT '',
                page_views       INTEGER NOT NULL DEFAULT 0,
                events           INTEGER NOT NULL DEFAULT 0,
                alert_state      INTEGER NOT NULL DEFAULT 0
            )""",
            "CREATE INDEX IF NOT EXISTS analytics_sessions_started ON analytics_sessions (started_at)",
            "CREATE INDEX IF NOT EXISTS analytics_sessions_last_seen ON analytics_sessions (last_seen_at)",
            "CREATE INDEX IF NOT EXISTS analytics_sessions_visitor ON analytics_sessions (visitor_id, started_at)",
            """CREATE TABLE IF NOT EXISTS analytics_pageviews (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id  TEXT NOT NULL,
                visitor_id  TEXT NOT NULL,
                ts          INTEGER NOT NULL,
                page        TEXT NOT NULL,
                title       TEXT NOT NULL DEFAULT ''
            )""",
            "CREATE INDEX IF NOT EXISTS analytics_pageviews_ts ON analytics_pageviews (ts)",
            "CREATE INDEX IF NOT EXISTS analytics_pageviews_session ON analytics_pageviews (session_id, ts)",
            "CREATE INDEX IF NOT EXISTS analytics_pageviews_page ON analytics_pageviews (page, ts)",
            """CREATE TABLE IF NOT EXISTS analytics_events (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id  TEXT NOT NULL,
                visitor_id  TEXT NOT NULL,
                ts          INTEGER NOT NULL,
                type        TEXT NOT NULL,
                label       TEXT NOT NULL DEFAULT '',
                target      TEXT NOT NULL DEFAULT '',
                page        TEXT NOT NULL DEFAULT ''
            )""",
            "CREATE INDEX IF NOT EXISTS analytics_events_ts ON analytics_events (ts)",
            "CREATE INDEX IF NOT EXISTS analytics_events_type ON analytics_events (type, ts)",
            "CREATE INDEX IF NOT EXISTS analytics_events_session ON analytics_events (session_id, ts)",
            """CREATE TABLE IF NOT EXISTS analytics_email_log (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                dedupe_key  TEXT NOT NULL UNIQUE,
                kind        TEXT NOT NULL,
                subject     TEXT NOT NULL DEFAULT '',
                status      TEXT NOT NULL,
                attempts    INTEGER NOT NULL DEFAULT 0,
                error       TEXT NOT NULL DEFAULT '',
                session_id  TEXT NOT NULL DEFAULT '',
                created_at  INTEGER NOT NULL,
                sent_at     INTEGER
            )""",
            "CREATE INDEX IF NOT EXISTS analytics_email_log_created ON analytics_email_log (created_at)",
            "CREATE INDEX IF NOT EXISTS analytics_email_log_kind ON analytics_email_log (kind, created_at)",
        ],
    ),
    (
        2,
        "real-time alerts: event ids, click details, email bodies for retries",
        [
            # What was clicked, and where the visitor was before. event_id comes
            # from the browser and makes a re-sent beacon a no-op.
            "ALTER TABLE analytics_events ADD COLUMN event_id TEXT",
            "ALTER TABLE analytics_events ADD COLUMN element TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE analytics_events ADD COLUMN prev_page TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE analytics_events ADD COLUMN nav TEXT NOT NULL DEFAULT ''",
            "CREATE UNIQUE INDEX IF NOT EXISTS analytics_events_event_id ON analytics_events (event_id)",
            # The rendered email is kept until it is sent, so a failed one can be retried.
            "ALTER TABLE analytics_email_log ADD COLUMN body TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE analytics_email_log ADD COLUMN event_id TEXT NOT NULL DEFAULT ''",
            "CREATE INDEX IF NOT EXISTS analytics_email_log_status ON analytics_email_log (status, created_at)",
        ],
    ),
]

_LEDGER = """CREATE TABLE IF NOT EXISTS analytics_migrations (
    version     INTEGER PRIMARY KEY,
    description TEXT NOT NULL,
    applied_at  INTEGER NOT NULL
)"""


def apply_migrations(turso: TursoClient) -> list[int]:
    """Apply every migration not yet recorded. Returns the versions applied."""
    turso.execute(_LEDGER)
    done = {row["version"] for row in turso.execute("SELECT version FROM analytics_migrations")}
    applied: list[int] = []
    for version, description, statements in MIGRATIONS:
        if version in done:
            continue
        # SQLite has no ADD COLUMN IF NOT EXISTS: run each one alone and treat
        # "duplicate column" as already applied, so a half-run migration can resume.
        for sql in [s for s in statements if s.lstrip().upper().startswith("ALTER TABLE")]:
            try:
                turso.execute(sql)
            except TursoError as exc:
                if "duplicate column" not in str(exc).lower():
                    raise
        turso.batch(
            [(sql, ()) for sql in statements if not sql.lstrip().upper().startswith("ALTER TABLE")]
            + [
                (
                    "INSERT OR IGNORE INTO analytics_migrations (version, description, applied_at) VALUES (?, ?, ?)",
                    (version, description, int(time.time())),
                )
            ]
        )
        logger.info("Applied analytics migration %d: %s", version, description)
        applied.append(version)
    return applied


class SchemaGuard:
    """Runs the migrations once per process, retrying on the next call if the
    database was unreachable the first time."""

    def __init__(self, turso: TursoClient) -> None:
        self._turso = turso
        self._ready = False
        self._lock = threading.Lock()

    def ensure(self) -> None:
        if self._ready:
            return
        with self._lock:
            if self._ready:
                return
            try:
                apply_migrations(self._turso)
            except TursoError:
                logger.exception("Analytics migrations could not run")
                raise
            self._ready = True
