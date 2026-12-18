import time

from app.analytics.auth import issue_session, verify_session

from .conftest import ADMIN

PROTECTED = [
    ("get", "/api/admin/analytics/status"),
    ("get", "/api/admin/analytics/overview"),
    ("get", "/api/admin/analytics/sessions"),
    ("get", "/api/admin/analytics/live"),
    ("get", "/api/admin/analytics/emails"),
    ("get", "/api/admin/analytics/sessions/s-abcdefgh1234"),
    ("post", "/api/admin/analytics/test-email"),
    ("post", "/api/admin/analytics/summary"),
]


def test_every_admin_endpoint_rejects_anonymous_requests(app_env):
    client, _, _ = app_env
    for method, path in PROTECTED:
        assert getattr(client, method)(path).status_code == 401, path
        assert getattr(client, method)(path, headers={"X-Admin-Token": "wrong"}).status_code == 401, path
        assert getattr(client, method)(path, headers={"Authorization": "Bearer 1.2.3"}).status_code == 401, path


def test_admin_token_and_session_both_work(app_env):
    client, _, _ = app_env
    assert client.get("/api/admin/analytics/status", headers=ADMIN).status_code == 200
    login = client.post("/api/admin/session", json={"token": ADMIN["X-Admin-Token"]})
    assert login.status_code == 200
    session = login.json()["session"]
    ok = client.get("/api/admin/analytics/overview", headers={"Authorization": f"Bearer {session}"})
    assert ok.status_code == 200
    assert ok.headers["cache-control"] == "no-store"


def test_status_never_contains_secrets(app_env):
    client, _, _ = app_env
    body = client.get("/api/admin/analytics/status", headers=ADMIN).text
    assert "super-secret-password" not in body and "test-cron-secret" not in body


def test_wrong_password_is_throttled(app_env):
    client, _, _ = app_env
    codes = [client.post("/api/admin/session", json={"token": "guess"}).status_code for _ in range(9)]
    assert codes[:8] == [401] * 8 and codes[8] == 429


def test_session_tokens_expire_and_cannot_be_forged():
    token, _ = issue_session("secret", hours=1)
    assert verify_session("secret", token)
    assert not verify_session("rotated-secret", token)
    expires, nonce, sig = token.split(".")
    assert not verify_session("secret", f"{int(expires) + 999999}.{nonce}.{sig}")
    old, _ = issue_session("secret", hours=1, now=time.time() - 7200)
    assert not verify_session("secret", old)


def test_cron_needs_its_secret(app_env):
    client, _, _ = app_env
    assert client.get("/api/analytics/cron/daily").status_code == 401
    assert client.get("/api/analytics/cron/daily", headers={"Authorization": "Bearer nope"}).status_code == 401
    ok = client.get("/api/analytics/cron/daily", headers={"Authorization": "Bearer test-cron-secret"})
    assert ok.status_code == 200
