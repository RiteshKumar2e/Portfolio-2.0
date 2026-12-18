"""Pure helpers: user agents, referrers, page paths and text sanitising.

Nothing here touches the network or the database, so it is cheap to call on
every tracking request and easy to test.
"""

import re
import unicodedata
from urllib.parse import parse_qs, urlsplit

# -- text ---------------------------------------------------------------------

_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def clean(value: object, limit: int = 200) -> str:
    """Any client-supplied value -> a short, single-line, printable string."""
    if value is None:
        return ""
    text = unicodedata.normalize("NFC", str(value))
    text = _CONTROL.sub(" ", text).strip()
    return re.sub(r"\s{2,}", " ", text)[:limit]


# -- page paths ----------------------------------------------------------------

_SECTION = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")


def normalise_page(raw: object) -> str:
    """`https://site/x?email=a@b#work` -> `/x#work`.

    The query string is dropped on purpose: it is where personal data ends up
    (search terms, emails in links). Campaign tags travel separately as utm_*.
    """
    text = clean(raw, 500)
    if not text:
        return "/"
    parts = urlsplit(text if "//" in text or text.startswith("/") else "/" + text)
    path = re.sub(r"/{2,}", "/", parts.path or "/")[:120] or "/"
    fragment = parts.fragment.lower()
    if fragment and _SECTION.match(fragment):
        return f"{path}#{fragment}"
    return path


def utm_from(raw: object) -> dict[str, str]:
    """utm_source / utm_medium / utm_campaign from a landing URL."""
    text = clean(raw, 500)
    query = parse_qs(urlsplit(text).query) if text else {}
    return {key: clean((query.get(f"utm_{key}") or [""])[0], 80).lower() for key in ("source", "medium", "campaign")}


# -- referrers -------------------------------------------------------------------

# (label, host pattern) — the first match wins.
_SOURCES: list[tuple[str, str]] = [
    ("Google", r"(^|\.)google\.[a-z.]+$"),
    ("Bing", r"(^|\.)bing\.com$"),
    ("DuckDuckGo", r"(^|\.)duckduckgo\.com$"),
    ("Yahoo", r"(^|\.)yahoo\.[a-z.]+$"),
    ("LinkedIn", r"(^|\.)(linkedin\.com|lnkd\.in)$"),
    ("GitHub", r"(^|\.)github\.(com|io)$"),
    ("X / Twitter", r"(^|\.)(twitter\.com|x\.com|t\.co)$"),
    ("Facebook", r"(^|\.)(facebook\.com|fb\.com|l\.facebook\.com)$"),
    ("Instagram", r"(^|\.)instagram\.com$"),
    ("Reddit", r"(^|\.)reddit\.com$"),
    ("YouTube", r"(^|\.)(youtube\.com|youtu\.be)$"),
    ("WhatsApp", r"(^|\.)(whatsapp\.com|wa\.me)$"),
    ("Unstop", r"(^|\.)unstop\.com$"),
    ("Email", r"(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com)$"),
    ("ChatGPT", r"(^|\.)(chatgpt\.com|chat\.openai\.com)$"),
]

_UTM_SOURCES = {
    "google": "Google",
    "linkedin": "LinkedIn",
    "github": "GitHub",
    "twitter": "X / Twitter",
    "x": "X / Twitter",
    "facebook": "Facebook",
    "instagram": "Instagram",
    "whatsapp": "WhatsApp",
    "email": "Email",
    "newsletter": "Email",
    "resume": "Résumé",
    "cv": "Résumé",
}


def referrer_host(referrer: object) -> str:
    text = clean(referrer, 500)
    if not text:
        return ""
    host = (urlsplit(text).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def classify_referrer(referrer: object, utm_source: str = "", own_hosts: tuple[str, ...] = ()) -> str:
    """Where a visit came from, as a short label: Google, LinkedIn, Direct…"""
    if utm_source:
        return _UTM_SOURCES.get(utm_source.lower(), utm_source[:40].title())
    host = referrer_host(referrer)
    if not host or host in own_hosts or any(host.endswith("." + own) for own in own_hosts):
        return "Direct"
    for label, pattern in _SOURCES:
        if re.search(pattern, host):
            return label
    return host[:60]


# -- user agents ---------------------------------------------------------------------

_BOT = re.compile(
    r"bot|crawl|spider|slurp|preview|scrape|fetch|headless|phantom|puppeteer|playwright|selenium|"
    r"lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python-|httpx|aiohttp|"
    r"go-http|java/|okhttp|axios|node-fetch|postman|insomnia|facebookexternalhit|embedly|"
    r"whatsapp|telegram|discord|skype|vercel|bingpreview|google-inspectiontool",
    re.IGNORECASE,
)

# (name, regex with the version in group 1) — order matters: Edge and Opera
# and Samsung carry "Chrome" in their UA too, Chrome carries "Safari".
_BROWSERS: list[tuple[str, str]] = [
    ("Edge", r"Edg(?:e|A|iOS)?/([\d.]+)"),
    ("Opera", r"(?:OPR|Opera)/([\d.]+)"),
    ("Samsung Internet", r"SamsungBrowser/([\d.]+)"),
    ("Brave", r"Brave/([\d.]+)"),
    ("Vivaldi", r"Vivaldi/([\d.]+)"),
    ("Firefox", r"(?:Firefox|FxiOS)/([\d.]+)"),
    ("Chrome", r"(?:Chrome|CriOS)/([\d.]+)"),
    ("Safari", r"Version/([\d.]+).*Safari/"),
]

_OSES: list[tuple[str, str]] = [
    ("iOS", r"iPhone|iPad|iPod"),
    ("Android", r"Android"),
    ("Windows", r"Windows NT"),
    ("macOS", r"Mac OS X|Macintosh"),
    ("ChromeOS", r"CrOS"),
    ("Linux", r"Linux"),
]


def is_bot(user_agent: str) -> bool:
    return not user_agent or len(user_agent) < 20 or bool(_BOT.search(user_agent))


def parse_user_agent(user_agent: str) -> dict[str, str]:
    """Browser + major version, OS and a device category."""
    ua = user_agent or ""
    browser, version = "Other", ""
    for name, pattern in _BROWSERS:
        match = re.search(pattern, ua)
        if match:
            browser, version = name, match.group(1).split(".")[0]
            break
    os_name = next((name for name, pattern in _OSES if re.search(pattern, ua)), "Other")

    if re.search(r"iPad|Tablet|PlayBook|Silk", ua) or (
        "Android" in ua and "Mobile" not in ua
    ):
        device = "Tablet"
    elif re.search(r"Mobi|iPhone|iPod|Android.*Mobile|Windows Phone", ua):
        device = "Mobile"
    else:
        device = "Desktop"
    return {"browser": browser, "browser_version": version, "os": os_name, "device": device}
