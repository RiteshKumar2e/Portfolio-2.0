from app.analytics.classify import (
    classify_referrer,
    clean,
    is_bot,
    normalise_page,
    parse_user_agent,
    utm_from,
)

from .conftest import CHROME, IPHONE

OWN = ("riteshkr.info", "localhost")


def test_desktop_chrome_with_version():
    assert parse_user_agent(CHROME) == {
        "browser": "Chrome",
        "browser_version": "131",
        "os": "Windows",
        "device": "Desktop",
    }


def test_iphone_safari_is_mobile_ios():
    ua = parse_user_agent(IPHONE)
    assert (ua["browser"], ua["browser_version"], ua["os"], ua["device"]) == ("Safari", "17", "iOS", "Mobile")


def test_edge_is_not_reported_as_chrome():
    ua = CHROME + " Edg/131.0.2903.70"
    assert parse_user_agent(ua)["browser"] == "Edge"


def test_android_tablet():
    ua = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
    assert parse_user_agent(ua)["device"] == "Tablet"


def test_bots_and_scripts_are_filtered():
    for ua in [
        "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        "curl/8.4.0",
        "python-requests/2.31",
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0 Safari/537.36",
        "LinkedInBot/1.0 (compatible; Mozilla/5.0)",
        "",
    ]:
        assert is_bot(ua), ua
    assert not is_bot(CHROME)
    assert not is_bot(IPHONE)


def test_referrer_sources():
    assert classify_referrer("https://www.google.co.in/", "", OWN) == "Google"
    assert classify_referrer("https://www.linkedin.com/feed/", "", OWN) == "LinkedIn"
    assert classify_referrer("https://lnkd.in/abc", "", OWN) == "LinkedIn"
    assert classify_referrer("https://github.com/RiteshKumar2e", "", OWN) == "GitHub"
    assert classify_referrer("", "", OWN) == "Direct"
    assert classify_referrer("https://riteshkr.info/#work", "", OWN) == "Direct"
    assert classify_referrer("https://news.ycombinator.com/item", "", OWN) == "news.ycombinator.com"
    assert classify_referrer("https://www.google.com/", "linkedin", OWN) == "LinkedIn"


def test_page_paths_drop_query_strings():
    assert normalise_page("https://riteshkr.info/?email=a@b.com#work") == "/#work"
    assert normalise_page("/#Projects") == "/#projects"
    assert normalise_page("/#<script>") == "/"
    assert normalise_page("") == "/"


def test_utm_and_clean():
    assert utm_from("https://riteshkr.info/?utm_source=LinkedIn&utm_medium=post")["source"] == "linkedin"
    assert clean("a\x00b\nc   d", 200) == "a b c d"
    assert len(clean("x" * 1000, 120)) == 120
