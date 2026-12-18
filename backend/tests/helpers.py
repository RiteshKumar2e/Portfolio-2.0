import json

from .conftest import CHROME


def ids(n: int) -> tuple[str, str]:
    return f"v-visitor{n:08d}", f"s-session{n:08d}"


def beacon(client, visitor, session, events, ua=CHROME, headers=None, **context):
    body = {"v": visitor, "s": session, "events": events, **context}
    return client.post(
        "/api/analytics/collect",
        content=json.dumps(body),
        headers={
            "content-type": "text/plain;charset=UTF-8",
            "user-agent": ua,
            "x-forwarded-for": "203.0.113.7",
            **(headers or {}),
        },
    )


def pv(page, title="", age_ms=0):
    return {"type": "pageview", "page": page, "title": title, "age_ms": age_ms}
