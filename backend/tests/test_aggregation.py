import time

from app.analytics.store import ist_day_bounds

from .conftest import ADMIN, IPHONE
from .helpers import beacon, ids, pv

IN = {"x-vercel-ip-city": "Jamshedpur", "x-vercel-ip-country-region": "JH", "x-vercel-ip-country": "IN"}
US = {"x-vercel-ip-city": "Seattle", "x-vercel-ip-country-region": "WA", "x-vercel-ip-country": "US"}


def seed(client):
    # visitor 1: two visits (second is returning), downloads the résumé
    v1, s1 = ids(21)
    beacon(client, v1, s1, [pv("/#home", age_ms=60000), pv("/#projects")], headers=IN, referrer="https://www.google.com/")
    beacon(client, v1, s1, [{"type": "resume_download", "label": "SDE", "target": "/r.pdf"}], headers=IN)
    beacon(client, v1, "s-secondvisit21", [pv("/#home")], headers=IN)
    # visitor 2: phone from LinkedIn, clicks a project
    v2, s2 = ids(22)
    beacon(client, v2, s2, [pv("/#home"), {"type": "project_click", "label": "GURUKUL AI", "target": "https://gurukul-ai.vercel.app"}],
           ua=IPHONE, headers=US, referrer="https://www.linkedin.com/")
    # visitor 3: bounce
    beacon(client, *ids(23), [pv("/#home")], headers=IN)


def test_overview_numbers(app_env):
    client, _, _ = app_env
    seed(client)
    data = client.get("/api/admin/analytics/overview", headers=ADMIN).json()
    t = data["totals"]
    assert t["visits"] == 4
    assert t["visitors"] == 3
    assert t["returning_visitors"] == 1
    assert t["new_visitors"] == 3
    assert t["pageviews"] == 5
    assert t["live"] == 4
    assert {r["name"]: r["visits"] for r in data["sources"]} == {"Direct": 2, "Google": 1, "LinkedIn": 1}
    assert {r["name"]: r["visits"] for r in data["devices"]} == {"Desktop": 3, "Mobile": 1}
    assert {r["name"]: r["visits"] for r in data["countries"]} == {"IN": 3, "US": 1}
    assert data["pages"][0] == {"page": "/#home", "views": 4, "visits": 4}
    assert data["resume"] == [{"type": "resume_download", "label": "SDE", "n": 1, "visitors": 1}]
    assert data["projects"][0]["label"] == "GURUKUL AI" and data["projects"][0]["clicks"] == 1
    assert sum(d["visits"] for d in data["trend"]["daily"]) == 4
    assert len(data["trend"]["monthly"]) == 1
    assert data["recent"][0]["type"] in {"pageview", "project_click", "resume_download"}


def test_sessions_search_and_pagination(app_env):
    client, _, _ = app_env
    seed(client)
    page1 = client.get("/api/admin/analytics/sessions?limit=2", headers=ADMIN).json()
    assert page1["total"] == 4 and len(page1["entries"]) == 2
    page3 = client.get("/api/admin/analytics/sessions?limit=2&offset=2", headers=ADMIN).json()
    assert len(page3["entries"]) == 2
    assert not {e["session_id"] for e in page1["entries"]} & {e["session_id"] for e in page3["entries"]}
    seattle = client.get("/api/admin/analytics/sessions?search=seattle", headers=ADMIN).json()
    assert seattle["total"] == 1 and seattle["entries"][0]["device"] == "Mobile"
    linkedin = client.get("/api/admin/analytics/sessions?search=LinkedIn", headers=ADMIN).json()
    assert linkedin["total"] == 1
    wildcard = client.get("/api/admin/analytics/sessions?search=%25", headers=ADMIN).json()
    assert wildcard["total"] == 0  # LIKE wildcards are escaped


def test_session_detail_timeline(app_env):
    client, _, _ = app_env
    seed(client)
    detail = client.get(f"/api/admin/analytics/sessions/{ids(21)[1]}", headers=ADMIN).json()
    assert [p["page"] for p in detail["pageviews"]] == ["/#home", "/#projects"]
    assert detail["events"][0]["type"] == "resume_download"


def test_date_filters(app_env):
    client, _, _ = app_env
    seed(client)
    empty = client.get("/api/admin/analytics/overview?start=2020-01-01&end=2020-01-31", headers=ADMIN).json()
    assert empty["totals"]["visits"] == 0
    assert client.get("/api/admin/analytics/overview?start=2026-02-30&end=2026-03-01", headers=ADMIN).status_code == 422
    assert client.get("/api/admin/analytics/overview?start=2026-03-02&end=2026-03-01", headers=ADMIN).status_code == 422


def test_ist_day_bounds():
    start, end = ist_day_bounds("2026-12-18")
    assert end - start == 86400
    assert time.strftime("%Y-%m-%d %H:%M", time.gmtime(start)) == "2026-12-17 18:30"
