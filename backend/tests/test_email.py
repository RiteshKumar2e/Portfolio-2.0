import smtplib
import time

from app.analytics.mailer import SMTPMailer

from .conftest import ADMIN, FakeSMTP, sent_messages
from .helpers import beacon, ids, pv

IN = {"x-vercel-ip-city": "Pune", "x-vercel-ip-country-region": "MH", "x-vercel-ip-country": "IN"}


def log(fake):
    return fake.execute("SELECT dedupe_key, kind, subject, status, attempts, error, body FROM analytics_email_log ORDER BY id")


def subjects():
    return [m["Subject"] for m in sent_messages()]


def html_of(message):
    return message.get_body(("html",)).get_content()


def visit(eid, page="/#home", nav="navigate"):
    return {"type": "visit", "id": eid, "page": page, "nav": nav}


def click(eid, type_, label="", target="", text="", el="link", page="/#home", prev=""):
    return {"type": type_, "id": eid, "label": label, "target": target, "text": text, "el": el, "page": page, "prev": prev}


# -- mailer ----------------------------------------------------------------------


def test_starttls_login_and_html_with_text_fallback(app_env):
    _, _, st = app_env
    result = SMTPMailer(st.settings).send("Subject", "<p>Hello</p>", "Hello")
    assert result.ok and result.attempts == 1
    server = FakeSMTP.instances[0]
    assert (server.host, server.port) == ("smtp.test.local", 587)
    assert server.calls == ["ehlo", "starttls", "ehlo", "login:mailer@test.local", "send", "quit"]
    message = server.sent[0]
    assert message["To"] == "owner@test.local"
    assert html_of(message).strip() == "<p>Hello</p>"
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
    assert not result.ok and result.attempts == 3 and not result.permanent

    smtp.fail_times = 10
    smtp.fail_with = smtplib.SMTPAuthenticationError(535, b"bad credentials")
    result = SMTPMailer(st.settings, retries=3).send("S", "<p>x</p>", "x")
    assert not result.ok and result.attempts == 1 and result.permanent  # never retried
    assert "SMTP_PASSWORD" in result.error and "super-secret-password" not in result.error


def test_refused_recipient_is_not_counted_as_sent(app_env, smtp):
    _, _, st = app_env
    smtp.refuse = True
    result = SMTPMailer(st.settings).send("S", "<p>x</p>", "x")
    assert not result.ok and result.permanent and "VISITOR_ALERT_EMAIL" in result.error


def test_one_connection_for_a_batch_of_emails(app_env):
    _, _, st = app_env
    mailer = SMTPMailer(st.settings)
    results = mailer.send_many([mailer.message(f"S{i}", "<p>x</p>", "x") for i in range(3)])
    assert all(r.ok for r in results)
    assert len(FakeSMTP.instances) == 1 and FakeSMTP.instances[0].calls.count("login:mailer@test.local") == 1


# -- one email per event -------------------------------------------------------------


def test_first_load_sends_a_new_visitor_email_with_every_detail(app_env):
    client, fake, _ = app_env
    v, s = ids(31)
    r = beacon(
        client, v, s, [visit("e-load000031"), pv("/#home", "Home")], headers=IN,
        referrer="https://www.linkedin.com/feed/", tz="Asia/Kolkata", lang="en-IN", screen="1920x1080",
    )
    assert r.status_code == 204
    assert subjects() == ["[PORTFOLIO ALERT] New Visitor - riteshkr.info"]  # the landing section is not mailed twice
    html = html_of(sent_messages()[0])
    for expected in (
        "Pune, MH, India", "LinkedIn", "Chrome 131", "Windows", "Desktop", "IST (UTC+05:30)", "UTC",
        "https://riteshkr.info/#home", "First-time visitor", v, s, "Asia/Kolkata", "navigate",
    ):
        assert expected in html, expected
    assert "Previous page" in html and "unavailable" in html
    entry = log(fake)[0]
    assert (entry["kind"], entry["status"], entry["attempts"], entry["body"]) == ("visit", "sent", 1, "")


def test_each_section_is_mailed_once_per_visit_with_previous_page(app_env):
    client, fake, _ = app_env
    v, s = ids(32)
    beacon(client, v, s, [visit("e-load000032"), pv("/#home")], headers=IN)
    beacon(client, v, s, [{**pv("/#projects", "Projects"), "prev": "/#home"}], headers=IN)
    beacon(client, v, s, [pv("/#home"), pv("/#projects"), pv("/#experience")], headers=IN)  # scrolling back and on
    assert subjects() == [
        "[PORTFOLIO ALERT] New Visitor - riteshkr.info",
        "[PORTFOLIO ALERT] Viewed Projects Section - riteshkr.info",
        "[PORTFOLIO ALERT] Viewed Experience Section - riteshkr.info",
    ]
    assert "https://riteshkr.info/#home" in html_of(sent_messages()[1]).split("Previous page")[1][:400]


def test_refresh_and_return_visits_each_send_an_email(app_env):
    client, _, _ = app_env
    v, s = ids(33)
    beacon(client, v, s, [visit("e-load000033"), pv("/#home")], headers=IN)
    beacon(client, v, s, [visit("e-reload00033", nav="reload"), pv("/#home")], headers=IN)
    beacon(client, v, "s-later0000033", [visit("e-again00033"), pv("/#home")], headers=IN)
    assert subjects() == [
        "[PORTFOLIO ALERT] New Visitor - riteshkr.info",
        "[PORTFOLIO ALERT] Page Refreshed - riteshkr.info",
        "[PORTFOLIO ALERT] Returning Visitor - riteshkr.info",
    ]
    assert "Returning visitor" in html_of(sent_messages()[2])


def test_every_meaningful_click_sends_its_own_email(app_env):
    client, fake, _ = app_env
    v, s = ids(34)
    beacon(client, v, s, [visit("e-load000034"), pv("/#home")], headers=IN)
    FakeSMTP.instances.clear()
    beacon(client, v, s, [
        click("e-click00001", "link_click", "GitHub", "https://github.com/someone", "GitHub", "link"),
        click("e-click00002", "resume_download", "ML", "/Resume_ML.pdf", "Résumé · ML", "link"),
        click("e-click00003", "nav_click", "Projects", "/#projects", "Projects", "menu"),
        click("e-click00004", "contact", "Email link", "mailto:x@y.z", "Email", "link"),
        click("e-click00005", "project_click", "Desk Scene", "https://github.com/someone/desk", "Code", "link"),
        click("e-click00006", "button_click", "Ask AI", "", "Ask AI", "button"),
        click("e-click00007", "link_click", "LinkedIn", "https://www.linkedin.com/in/someone", "LinkedIn", "link"),
    ], headers=IN)
    assert subjects() == [
        "[PORTFOLIO ALERT] Someone Clicked GitHub - riteshkr.info",
        "[PORTFOLIO ALERT] Resume Downloaded (ML) - riteshkr.info",
        "[PORTFOLIO ALERT] Menu Clicked - Projects - riteshkr.info",
        "[PORTFOLIO ALERT] Someone Clicked Email - riteshkr.info",
        "[PORTFOLIO ALERT] Someone Opened Desk Scene on GitHub - riteshkr.info",
        "[PORTFOLIO ALERT] Button Clicked - Ask AI - riteshkr.info",
        "[PORTFOLIO ALERT] Someone Clicked LinkedIn - riteshkr.info",
    ]
    assert len(FakeSMTP.instances) == 1  # one SMTP connection for the batch
    github = html_of(sent_messages()[0])
    for expected in ("https://github.com/someone", "Element type", "link", "Clicked element", "GitHub"):
        assert expected in github
    assert "x@y.z" not in html_of(sent_messages()[3])  # the address itself is never recorded
    assert {r["status"] for r in log(fake)} == {"sent"}


def test_a_beacon_delivered_twice_sends_one_email(app_env):
    client, fake, _ = app_env
    v, s = ids(35)
    batch = [visit("e-load000035"), pv("/#home"), click("e-dupe000035", "link_click", "GitHub", "https://github.com/x")]
    beacon(client, v, s, batch, headers=IN)
    beacon(client, v, s, batch, headers=IN)
    assert len(sent_messages()) == 2
    assert len(fake.execute("SELECT id FROM analytics_events WHERE event_id = 'e-dupe000035'")) == 1


def test_passive_events_and_heartbeats_send_nothing(app_env):
    client, _, _ = app_env
    v, s = ids(36)
    beacon(client, v, s, [{"type": "heartbeat"}, {"type": "project_view", "label": "X"}, {"type": "end"}], headers=IN)
    assert sent_messages() == []


def test_flood_guard_is_recorded_not_silent(app_env, monkeypatch):
    client, fake, st = app_env
    monkeypatch.setattr(st.settings, "analytics_alert_max_per_session", 2)
    v, s = ids(37)
    beacon(client, v, s, [visit("e-load000037"), pv("/#home")], headers=IN)
    beacon(client, v, s, [click(f"e-flood0000{n}", "button_click", f"B{n}") for n in range(3)], headers=IN)
    statuses = [r["status"] for r in log(fake)]
    assert statuses == ["sent", "sent", "rate_limited", "rate_limited"]
    assert "ANALYTICS_EMAIL_MAX_PER_SESSION" in log(fake)[-1]["error"]


def test_visitor_text_is_escaped_in_emails(app_env):
    client, _, _ = app_env
    beacon(
        client, *ids(38), [click("e-xss0000038", "contact", "<script>alert(1)</script>", text="<img src=x onerror=1>")],
        headers={"x-vercel-ip-city": "<b>Evil</b>", "x-vercel-ip-country": "IN"},
    )
    html = html_of(sent_messages()[0])
    assert "<script>" not in html and "<b>Evil</b>" not in html and "<img" not in html and "&lt;script&gt;" in html


def test_emails_can_be_switched_off(app_env, monkeypatch):
    client, fake, st = app_env
    monkeypatch.setattr(st.settings, "analytics_alerts", ["off"])
    beacon(client, *ids(39), [visit("e-load000039"), pv("/#home")], headers=IN)
    assert sent_messages() == [] and log(fake) == []


# -- failures and retries --------------------------------------------------------------


def test_temporary_failure_is_stored_then_retried(app_env, smtp):
    client, fake, st = app_env
    smtp.fail_times = 10
    response = beacon(client, *ids(40), [visit("e-load000040"), pv("/#home")], headers=IN)
    assert response.status_code == 204
    entry = log(fake)[0]
    assert entry["status"] == "failed" and entry["attempts"] == 3 and "will retry" in entry["error"]
    assert entry["body"]  # kept so it can be re-sent
    smtp.fail_times = 0
    assert st.notifier.retry_failed() == [{"id": 1, "status": "sent", "error": ""}]
    entry = log(fake)[0]
    assert (entry["status"], entry["attempts"], entry["body"]) == ("sent", 4, "")
    assert subjects() == ["[PORTFOLIO ALERT] New Visitor - riteshkr.info"]
    assert st.notifier.retry_failed() == []  # nothing left


def test_abandoned_pending_email_is_picked_up(app_env):
    client, fake, st = app_env
    st.store.claim_email("event:e-lost000041", "visit", "S", "s-x0000041", '{"subject":"S","html":"<p>h</p>","text":"t"}')
    assert st.notifier.retry_failed() == []  # too fresh: its sender may still be working
    fake.execute("UPDATE analytics_email_log SET created_at = created_at - 300")
    assert st.notifier.retry_failed()[0]["status"] == "sent"


def test_bad_credentials_are_reported_with_the_fix(app_env, smtp):
    client, fake, _ = app_env
    smtp.fail_times = 10
    smtp.fail_with = smtplib.SMTPAuthenticationError(535, b"5.7.8 Username and Password not accepted")
    beacon(client, *ids(42), [visit("e-load000042"), pv("/#home")], headers=IN)
    entry = log(fake)[0]
    assert entry["status"] == "error" and entry["attempts"] == 1
    assert "SMTP_PASSWORD" in entry["error"] and "super-secret-password" not in entry["error"]


def test_retry_sweep_runs_from_the_tracking_endpoint(app_env, smtp):
    from app.analytics import routes

    client, fake, _ = app_env
    smtp.fail_times = 3
    beacon(client, *ids(43), [visit("e-load000043"), pv("/#home")], headers=IN)
    assert log(fake)[0]["status"] == "failed"
    routes._last_retry[0] = 0.0
    beacon(client, *ids(43), [{"type": "heartbeat"}], headers=IN)
    assert log(fake)[0]["status"] == "sent"


# -- summary and admin ---------------------------------------------------------------------


def test_daily_summary_is_sent_once_per_day(app_env):
    client, fake, st = app_env
    beacon(client, *ids(44), [visit("e-load000044"), pv("/"), pv("/#projects")], headers=IN)
    FakeSMTP.instances.clear()
    first = st.notifier.daily_summary(day=None)
    from app.analytics.store import _ist_day

    today = _ist_day(int(time.time()))
    assert st.notifier.daily_summary(day=today)["status"] == "sent"
    assert st.notifier.daily_summary(day=today)["status"] == "already-sent"
    assert first["status"] == "sent"
    assert any(f"Daily summary · {today} · 1 visitors" in s for s in subjects())


def test_test_email_endpoint_is_admin_only_and_safe(app_env):
    client, _, _ = app_env
    assert client.post("/api/admin/analytics/test-email").status_code == 401
    ok = client.post("/api/admin/analytics/test-email", headers=ADMIN)
    assert ok.status_code == 200
    assert ok.json()["to"] == "ow***@test.local"
    assert "super-secret-password" not in ok.text and "mailer@test.local" not in ok.text
    codes = [client.post("/api/admin/analytics/test-email", headers=ADMIN).status_code for _ in range(5)]
    assert codes[-1] == 429


def test_neutral_endpoint_alias_works(app_env):
    import json

    client, fake, _ = app_env
    v, s = ids(45)
    r = client.post(
        "/api/pulse",
        content=json.dumps({"v": v, "s": s, "events": [visit("e-load000045"), pv("/#home")]}),
        headers={"content-type": "text/plain;charset=UTF-8", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"},
    )
    assert r.status_code == 204 and len(sent_messages()) == 1


def test_unusable_from_address_falls_back_to_the_smtp_login(app_env, monkeypatch):
    _, _, st = app_env
    monkeypatch.setattr(st.settings, "smtp_from_email", "Portoflio <someone@localhost>")
    message = SMTPMailer(st.settings).message("S", "<p>x</p>", "x")
    assert message["From"] == "Portfolio Analytics <mailer@test.local>"
    assert "localhost" not in message["Message-ID"]


def test_named_from_address_is_kept_when_valid(app_env, monkeypatch):
    _, _, st = app_env
    monkeypatch.setattr(st.settings, "smtp_from_email", "Portfolio <alerts@example.com>")
    message = SMTPMailer(st.settings).message("S", "<p>x</p>", "x")
    assert message["From"] == "Portfolio Analytics <alerts@example.com>"
    assert message["Message-ID"].endswith("@example.com>")
