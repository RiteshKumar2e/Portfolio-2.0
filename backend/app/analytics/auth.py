"""Owner authentication for the analytics dashboard.

The dashboard signs in once with ADMIN_TOKEN and receives a short-lived,
HMAC-signed session token, so the long-lived admin secret is not kept in the
browser. Sessions are stateless (nothing to store server-side) and are all
invalidated at once by rotating ADMIN_TOKEN.

Accepted on every admin analytics endpoint, in this order:
  Authorization: Bearer <session token>
  X-Admin-Token: <ADMIN_TOKEN>            (scripts, curl, the old admin page)
"""

import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from typing import Optional

_SCOPE = b"portfolio-analytics-session-v1"


def _key(admin_token: str) -> bytes:
    return hashlib.sha256(_SCOPE + b":" + admin_token.encode()).digest()


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def issue_session(admin_token: str, hours: float, now: Optional[float] = None) -> tuple[str, int]:
    expires = int((now or time.time()) + hours * 3600)
    body = f"{expires}.{secrets.token_urlsafe(12)}"
    signature = _b64(hmac.new(_key(admin_token), body.encode(), hashlib.sha256).digest())
    return f"{body}.{signature}", expires


def verify_session(admin_token: str, token: str, now: Optional[float] = None) -> bool:
    if not admin_token or not token or token.count(".") != 2:
        return False
    expires, nonce, signature = token.split(".")
    expected = _b64(hmac.new(_key(admin_token), f"{expires}.{nonce}".encode(), hashlib.sha256).digest())
    if not hmac.compare_digest(signature, expected):
        return False
    try:
        return int(expires) > (now or time.time())
    except ValueError:
        return False


class LoginThrottle:
    """At most `attempts` failed sign-ins per client per window (in memory)."""

    def __init__(self, attempts: int = 8, window: float = 900) -> None:
        self.attempts = attempts
        self.window = window
        self._failures: dict[str, deque[float]] = defaultdict(deque)

    def blocked(self, key: str) -> bool:
        now = time.monotonic()
        bucket = self._failures[key]
        while bucket and now - bucket[0] > self.window:
            bucket.popleft()
        return len(bucket) >= self.attempts

    def fail(self, key: str) -> None:
        self._failures[key].append(time.monotonic())
        if len(self._failures) > 4096:
            self._failures.clear()

    def reset(self, key: str) -> None:
        self._failures.pop(key, None)
