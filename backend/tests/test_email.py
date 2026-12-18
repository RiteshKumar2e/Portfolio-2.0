import smtplib

from app.analytics.mailer import SMTPMailer

from .conftest import ADMIN, FakeSMTP, sent_messages
from .helpers import beacon, ids, pv

IN = {"x-vercel-ip-city": "Pune", "x-vercel-ip-country-region": "MH", "x-vercel-ip-country": "IN"}


def log(fake):
    return fake.execute("SELECT dedupe_key, kind, status, attempts, error FROM analytics_email_log ORDER BY id")


def test_starttls_login_and_html_with_text_fallback(app_env):
    _, _, st = app_env
    result = SMTPMailer(st.settings).send("Subject", "<p>Hello</p>", "Hello")
    assert result.ok and result.attempts == 1
    server = FakeSMTP.instances[0]
    assert (server.host, server.port) == ("smtp.test.local", 587)
    assert server.calls == ["ehlo", "starttls", "ehlo", "login:mailer@test.local", "send"]
    message = server.sent[0]
    assert message["To"] == "owner@test.local"
    assert message.get_body(("html",)).get_content().strip() == "<p>Hello</p>"
    assert message.get_body(("plain",)).get_content().strip() == "Hello"


def test_transient_failures_are_retried(app_env, smtp):
    _, _, st = app_env
    smtp.fail_times = 2
    result = SMTPMailer(st.settings, retries=3).send("S", "<p>x</p>", "x")
    assert result.ok and result.attempts == 3


def test_gives_up_after_retries_and_on_bad_credentials(app_env, smtp):
    _, _, st = app_env
    smtp.fail_times = 10
    result = SMTPMailer(st.settings, retries=3).send("S", "<p>x</p>", "x")
    assert not result.ok and result.attempts == 3

    smtp.fail_times = 10
    smtp.fail_with = smtplib.SMTPAuthenticationError(535, b"bad credentials")
    result = SMTPMailer(st.settings, retries=3).send("S", "<p>x</p>", "x")
    assert not result.ok and result.attempts == 1  # never retried
    assert "super-secret-password" not in result.error


def test_new_visitor_alert_is_sent_once_when_engaged(app_env):
    client, fake, _ = app_env
    v, s = ids(31)
    beacon(client, v, s, [pv("/#home")], headers=IN, referrer="https://www.linkedin.com/feed/")
    assert sent_messages() == []  # one page view: not engaged yet
    beacon(client, v, s, [pv("/#projects")], headers=IN)
    beacon(client, v, s, [pv("/#contact")], headers=IN)
    messages = sent_messages()
    assert len(messages) == 1
    assert messages[0]["Subject"] == "[Portfolio] New visitor from Pune, MH, India"
    html = messages[0].get_body(("html",)).get_content()
    for expected in ("Pune, MH, India", "LinkedIn", "Desktop · Windows · Chrome 131", "/#projects"):
        assert expected in html
    assert [r["status"] for r in log(fake)] == ["sent"]


def test_returning_visitor_and_resume_alerts_are_deduplicated(app_env):
    client, fake, _ = app_env
    v, s = ids(32)
    beacon(client, v, s, [pv("/"), pv("/#work")], headers=IN)  # new-visitor alert
    for n in range(3):  # three more visits the same day: one returning alert
        beacon(client, v, f"s-again{n}session32", [pv("/"), pv("/#work")], headers=IN)
    for n in range(2):  # two downloads in the same session: one résumé alert
        beacon(client, v, "s-again0session32", [{"type": "resume_download", "label": "ML", "target": "/r.pdf"}])
    kinds = [r["kind"] for r in log(fake)]
    assert kinds == ["new", "returning", "resume"]
    assert len(sent_messages()) == 3


def test_hourly_limit_suppresses_alerts(app_env, monkeypatch):
    client, fake, st = app_env
    monkeypatch.setattr(st.settings, "analytics_alert_max_per_hour", 2)
    for n in range(4):
        beacon(client, f"v-visitor4{n}000000", f"s-session4{n}000000", [pv("/"), pv("/#work")], headers=IN)
    assert [r["status"] for r in log(fake)] == ["sent", "sent", "suppressed", "suppressed"]
    assert len(sent_messages()) == 2


def test_visitor_text_is_escaped_in_emails(app_env):
    client, _, _ = app_env
    beacon(
        client, *ids(33), [pv("/", '<img src=x onerror=alert(1)>'), {"type": "contact", "label": "<script>alert(1)</script>"}],
        headers={"x-vercel-ip-city": "<b>Evil</b>", "x-vercel-ip-country": "IN"},
    )
    html = sent_messages()[0].get_body(("html",)).get_content()
    assert "<script>" not in html and "<b>Evil</b>" not in html and "&lt;script&gt;" in html


def test_daily_summary_is_sent_once_per_day(app_env):
    client, fake, st = app_env
    beacon(client, *ids(34), [pv("/"), pv("/#projects")], headers=IN)
    FakeSMTP.instances.clear()
    first = st.notifier.daily_summary(day=None)
    from app.analytics.store import _ist_day
    import time

    today = _ist_day(int(time.time()))
    assert st.notifier.daily_summary(day=today)["status"] == "sent"
    assert st.notifier.daily_summary(day=today)["status"] == "already-sent"
    assert first["status"] == "sent"
    subjects = [m["Subject"] for m in sent_messages()]
    assert any(f"Daily summary · {today} · 1 visitors" in s for s in subjects)


def test_test_email_endpoint_is_admin_only_and_safe(app_env):
    client, _, _ = app_env
    assert client.post("/api/admin/analytics/test-email").status_code == 401
    ok = client.post("/api/admin/analytics/test-email", headers=ADMIN)
    assert ok.status_code == 200
    assert ok.json()["to"] == "ow***@test.local"
    assert "super-secret-password" not in ok.text and "mailer@test.local" not in ok.text
    codes = [client.post("/api/admin/analytics/test-email", headers=ADMIN).status_code for _ in range(5)]
    assert codes[-1] == 429


def test_failed_delivery_is_logged_not_raised(app_env, smtp):
    client, fake, _ = app_env
    smtp.fail_times = 10
    response = beacon(client, *ids(35), [pv("/"), pv("/#work")], headers=IN)
    assert response.status_code == 204
    entry = log(fake)[0]
    assert entry["status"] == "failed" and entry["attempts"] == 3
