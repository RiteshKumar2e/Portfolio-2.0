import time

from .conftest import ADMIN, IPHONE
from .helpers import beacon, ids, pv


def rows(fake, sql, *args):
    return fake.execute(sql, args)


def test_first_visit_creates_session_with_location_device_and_source(app_env):
    client, fake, _ = app_env
    v, s = ids(1)
    response = beacon(
        client, v, s, [pv("https://riteshkr.info/?utm_source=linkedin#home", "Home")],
        ua=IPHONE,
        headers={"x-vercel-ip-city": "Jamshedpur", "x-vercel-ip-country-region": "JH", "x-vercel-ip-country": "IN"},
        landing="https://riteshkr.info/?utm_source=linkedin&utm_campaign=launch",
        referrer="https://www.linkedin.com/feed/",
        screen="390x844", lang="en-IN", tz="Asia/Kolkata",
    )
    assert response.status_code == 204
    session = rows(fake, "SELECT * FROM analytics_sessions WHERE session_id = ?", s)[0]
    assert session["is_returning"] == 0
    assert (session["city"], session["region"], session["country"]) == ("Jamshedpur", "JH", "IN")
    assert (session["device"], session["os"], session["browser"]) == ("Mobile", "iOS", "Safari")
    assert session["referrer_source"] == "LinkedIn"
    assert session["utm_campaign"] == "launch"
    assert session["landing_page"] == "/"
    assert session["page_views"] == 1
    assert rows(fake, "SELECT sessions FROM analytics_visitors WHERE visitor_id = ?", v)[0]["sessions"] == 1


def test_second_session_of_same_browser_is_returning(app_env):
    client, fake, _ = app_env
    v, s1 = ids(2)
    beacon(client, v, s1, [pv("/#home")])
    beacon(client, v, s1, [pv("/#work")])  # same session: still the first visit
    beacon(client, v, "s-anothersession2", [pv("/#home")])
    first, second = rows(fake, "SELECT is_returning FROM analytics_sessions WHERE visitor_id = ? ORDER BY session_id DESC", v)
    assert (first["is_returning"], second["is_returning"]) == (0, 1)
    assert rows(fake, "SELECT sessions FROM analytics_visitors WHERE visitor_id = ?", v)[0]["sessions"] == 2


def test_page_views_and_interactions_are_recorded(app_env):
    client, fake, _ = app_env
    v, s = ids(3)
    beacon(client, v, s, [
        pv("/#home", age_ms=40000), pv("/#home", age_ms=39000), pv("/#projects", age_ms=30000),
        {"type": "project_click", "label": "QuickFix AI Customer Agent", "target": "https://github.com/x/quickfix?tab=1", "page": "/#projects"},
        {"type": "resume_download", "label": "SDE", "target": "/Ritesh_Kumar_Resume_SDE.pdf"},
        {"type": "contact", "label": "LinkedIn"},
    ])
    session = rows(fake, "SELECT * FROM analytics_sessions WHERE session_id = ?", s)[0]
    assert session["page_views"] == 2  # the repeated #home is not a second view
    assert session["events"] == 3
    assert session["duration_s"] >= 39
    events = rows(fake, "SELECT type, label, target FROM analytics_events WHERE session_id = ? ORDER BY id", s)
    assert events[0] == {"type": "project_click", "label": "QuickFix AI Customer Agent", "target": "github.com/x/quickfix"}
    assert events[1]["target"] == "/Ritesh_Kumar_Resume_SDE.pdf"


def test_untrusted_input_is_sanitised_and_unknown_types_dropped(app_env):
    client, fake, _ = app_env
    v, s = ids(4)
    beacon(client, v, s, [
        pv("/?q=secret#work", "<b>x</b>\x00" + "y" * 400),
        {"type": "password_typed", "label": "hunter2"},
        {"type": "contact", "label": "Email\ncard"},
    ])
    page = rows(fake, "SELECT page, title FROM analytics_pageviews WHERE session_id = ?", s)[0]
    assert page["page"] == "/#work" and "secret" not in page["page"]
    assert len(page["title"]) <= 120 and "\x00" not in page["title"]
    labels = [r["label"] for r in rows(fake, "SELECT label FROM analytics_events WHERE session_id = ?", s)]
    assert labels == ["Email card"]


def test_malformed_payloads_are_rejected(app_env):
    client, fake, _ = app_env
    assert beacon(client, "not-an-id", "s-abcdefgh1234", [pv("/")]).status_code == 400
    bad = client.post("/api/analytics/collect", content="{not json", headers={"user-agent": IPHONE})
    assert bad.status_code == 400
    huge = client.post("/api/analytics/collect", content="x" * 40000, headers={"user-agent": IPHONE})
    assert huge.status_code == 413
    assert rows(fake, "SELECT COUNT(*) AS n FROM analytics_sessions")[0]["n"] == 0


def test_bots_automation_and_do_not_track_are_not_stored(app_env):
    client, fake, _ = app_env
    beacon(client, *ids(5), [pv("/")], ua="Mozilla/5.0 (compatible; Googlebot/2.1)")
    beacon(client, *ids(6), [pv("/")], webdriver=True)
    beacon(client, *ids(7), [pv("/")], headers={"sec-gpc": "1"})
    assert rows(fake, "SELECT COUNT(*) AS n FROM analytics_sessions")[0]["n"] == 0


def test_rate_limit(app_env, monkeypatch):
    client, _, st = app_env
    monkeypatch.setattr(st.settings, "analytics_rate_limit", 3)
    codes = [beacon(client, *ids(8), [{"type": "heartbeat"}]).status_code for _ in range(5)]
    assert codes[:3] == [204, 204, 204] and codes[-1] == 429


def test_raw_ip_is_never_stored(app_env):
    client, fake, _ = app_env
    beacon(client, *ids(9), [pv("/")], headers={"x-forwarded-for": "198.51.100.23"})
    for table in ("analytics_sessions", "analytics_visitors", "analytics_pageviews", "analytics_events"):
        for row in rows(fake, f"SELECT * FROM {table}"):
            assert "198.51.100.23" not in " ".join(str(v) for v in row.values())


def test_live_sessions_expire_and_end(app_env, monkeypatch):
    client, fake, _ = app_env
    v1, s1 = ids(10)
    v2, s2 = ids(11)
    v3, s3 = ids(12)
    beacon(client, v1, s1, [pv("/#work")])
    beacon(client, v2, s2, [pv("/#home")])
    beacon(client, v2, s2, [{"type": "end"}])
    beacon(client, v3, s3, [pv("/#home")])
    stale = int(time.time()) - 600
    fake.execute("UPDATE analytics_sessions SET last_seen_at = ? WHERE session_id = ?", (stale, s3))

    live = client.get("/api/admin/analytics/live", headers=ADMIN).json()["sessions"]
    assert [row["session_id"] for row in live] == [s1]
    assert live[0]["current_page"] == "/#work"

    # a heartbeat after `end` (tab restored) makes the session live again
    beacon(client, v2, s2, [{"type": "heartbeat"}])
    live = client.get("/api/admin/analytics/live", headers=ADMIN).json()["sessions"]
    assert {row["session_id"] for row in live} == {s1, s2}


def test_analytics_failure_never_breaks_the_page(app_env, monkeypatch):
    client, fake, st = app_env

    def boom(*a, **k):
        raise RuntimeError("database down")

    monkeypatch.setattr(st.store, "ingest", boom)
    assert beacon(client, *ids(13), [pv("/")]).status_code == 204


def test_migrations_are_idempotent(app_env):
    from app.analytics.migrations import apply_migrations

    _, fake, _ = app_env
    # the fixture already migrated this database: running again is a no-op
    assert apply_migrations(fake) == []
    assert fake.execute("SELECT version FROM analytics_migrations ORDER BY version") == [{"version": 1}, {"version": 2}]


def test_half_applied_column_migration_resumes(app_env):
    from app.analytics.migrations import apply_migrations

    _, fake, _ = app_env
    # columns already added but the ledger row missing (a crash mid-migration)
    fake.execute("DELETE FROM analytics_migrations WHERE version = 2")
    assert apply_migrations(fake) == [2]
    assert apply_migrations(fake) == []
