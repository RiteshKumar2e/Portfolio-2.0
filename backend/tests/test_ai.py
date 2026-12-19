"""Ask AI: shared usage limits, history trimming, model failover and the chat endpoint."""

import asyncio
import json
import time

import httpx
import pytest

from app.ai_guard import UsageLimiter
from app.config import Settings
from app.llm import LLMError, LLMRouter
from app.schemas import ChatRequest
from app.turso import TursoError

from .conftest import FakeTurso


# -- shared usage limits (Turso) ---------------------------------------------------------


def limiter(fake=None, **limits) -> UsageLimiter:
    s = Settings()
    s.ai_limit_per_minute = limits.get("minute", 3)
    s.ai_limit_per_visitor_day = limits.get("day", 5)
    s.ai_limit_total_day = limits.get("total", 100)
    return UsageLimiter(fake or FakeTurso(), s, salt="test-salt")


def test_per_minute_limit_and_retry_after():
    lim = limiter()
    now = 1_800_000_010.0
    assert [lim.check("v-aaaaaaaa", "1.2.3.4", now).allowed for _ in range(3)] == [True, True, True]
    v = lim.check("v-aaaaaaaa", "1.2.3.4", now)
    assert not v.allowed and v.retry_after == 50 and "50 seconds" in v.message
    assert lim.check("v-aaaaaaaa", "1.2.3.4", now + 60).allowed  # next minute


def test_limits_are_shared_between_instances():
    fake = FakeTurso()
    a, b = limiter(fake), limiter(fake)  # two serverless instances, one database
    now = 1_800_000_000.0
    a.check("v-shared01", "", now)
    b.check("v-shared01", "", now)
    a.check("v-shared01", "", now)
    assert not b.check("v-shared01", "", now).allowed


def test_daily_and_total_limits():
    lim = limiter(minute=0, day=2, total=3)
    now = 1_800_000_000.0
    assert lim.check("v-one00000", "", now).allowed and lim.check("v-one00000", "", now).allowed
    assert "today's question limit" in lim.check("v-one00000", "", now).message
    assert lim.check("v-two00000", "", now).allowed is False  # 4th request today overall
    assert "full allowance" in lim.check("v-two00000", "", now).message


def test_no_ip_or_visitor_id_is_stored_readably():
    fake = FakeTurso()
    limiter(fake).check("v-secret99", "203.0.113.9", 1_800_000_000.0)
    limiter(fake).check("", "203.0.113.9", 1_800_000_000.0)
    keys = " ".join(r["bucket"] for r in fake.execute("SELECT bucket FROM ai_usage"))
    assert "203.0.113.9" not in keys and "v-secret99" not in keys


def test_database_failure_allows_the_request():
    class Down(FakeTurso):
        def batch(self, statements):
            raise TursoError("unreachable")

    assert limiter(Down()).check("v-aaaaaaaa", "1.2.3.4").allowed


def test_expired_counters_are_cleaned_up():
    fake = FakeTurso()
    lim = limiter(fake)
    lim.check("v-aaaaaaaa", "", 1_800_000_000.0)
    lim._last_cleanup = 0
    lim.check("v-bbbbbbbb", "", 1_800_000_000.0 + 3 * 86400)
    assert all(r["expires_at"] > 1_800_000_000 + 3 * 86400 for r in fake.execute("SELECT expires_at FROM ai_usage"))


# -- conversation history ----------------------------------------------------------------


def test_history_is_trimmed_to_budget_and_starts_with_the_visitor():
    from app import main

    long_answer = "x" * 9000
    payload = ChatRequest(
        message="And the hardest part?",
        history=[{"role": "assistant", "content": "orphan answer"}]
        + [{"role": "user", "content": f"q{i}"} if i % 2 == 0 else {"role": "assistant", "content": long_answer[:8000]} for i in range(10)],
    )
    trimmed = main.trim_history(payload)
    assert trimmed[0]["role"] == "user"
    assert sum(len(m["content"]) for m in trimmed) <= main.settings.max_history_chars
    assert all(len(m["content"]) <= main.MAX_REPLAYED_ANSWER_CHARS for m in trimmed if m["role"] == "assistant")
    assert trimmed[-1]["role"] == "assistant"  # newest turns are the ones kept


# -- model failover -------------------------------------------------------------------------


def router(monkeypatch, handler, models="m1,m2,m3") -> LLMRouter:
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    monkeypatch.setenv("GROQ_MODELS", models)
    monkeypatch.setenv("GEMINI_API_KEY", "")
    r = LLMRouter(Settings())
    r._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return r


def sse(*chunks: str) -> bytes:
    lines = [f"data: {json.dumps({'choices': [{'delta': {'content': c}}]})}\n\n" for c in chunks]
    return ("".join(lines) + "data: [DONE]\n\n").encode()


async def collect(r: LLMRouter, **kw) -> tuple[str, list[str]]:
    used: list[str] = []
    text = ""
    async for chunk in r.stream_chat([{"role": "user", "content": "hi"}], on_model_selected=used.append, **kw):
        text += chunk
    return text, used


def test_rate_limited_model_fails_over_to_the_next(monkeypatch):
    def handler(request):
        model = json.loads(request.content)["model"]
        if model == "m1":
            return httpx.Response(429, json={"error": {"message": "rate limited"}}, headers={"retry-after": "30"})
        return httpx.Response(200, content=sse("Hello", " there"))

    r = router(monkeypatch, handler)
    text, used = asyncio.run(collect(r))
    assert text == "Hello there" and len(used) == 1 and used[0].endswith("m2")
    assert any(m["model"].endswith("m1") and m["cooldown_seconds_left"] > 0 for m in r.health_snapshot())


def test_timeout_fails_over(monkeypatch):
    def handler(request):
        if json.loads(request.content)["model"] == "m1":
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, content=sse("ok"))

    text, used = asyncio.run(collect(router(monkeypatch, handler)))
    assert text == "ok" and used[0].endswith("m2")


def test_every_model_down_gives_a_clear_error(monkeypatch):
    r = router(monkeypatch, lambda request: httpx.Response(503, text="down"))
    with pytest.raises(LLMError) as err:
        asyncio.run(collect(r))
    assert "temporarily unavailable" in str(err.value)


def test_deadline_stops_trying_more_models(monkeypatch):
    calls = []

    def handler(request):
        calls.append(json.loads(request.content)["model"])
        return httpx.Response(503, text="down")

    r = router(monkeypatch, handler)
    with pytest.raises(LLMError) as err:
        asyncio.run(collect(r, deadline=time.monotonic() - 1))
    assert calls == ["m1"] and err.value.status_code == 503 and "busy" in str(err.value)


# -- the endpoint ------------------------------------------------------------------------------


class FakeRouter:
    models = ["groq:fake"]

    def __init__(self, chunks=("Hi", "!"), error: Exception | None = None):
        self.chunks, self.error, self.seen = chunks, error, []

    def health_snapshot(self):
        return []

    async def stream_chat(self, messages, on_model_selected=None, compact_messages=None, deadline=None):
        self.seen.append(messages)
        if self.error:
            raise self.error
        on_model_selected and on_model_selected("groq:fake")
        for c in self.chunks:
            yield c


@pytest.fixture
def chat_app(monkeypatch):
    from fastapi.testclient import TestClient

    from app import main

    fake = FakeTurso()
    monkeypatch.setattr(main, "usage", UsageLimiter(fake, main.settings, salt="t"))
    monkeypatch.setattr(main.settings, "ai_limit_per_minute", 2)
    monkeypatch.setattr(main.chat_log, "append", lambda entry: None)  # never touch the real log
    main._hits.clear()
    client = TestClient(main.app)
    router = FakeRouter()
    main.app.state.llm = router
    yield client, router


def ask(client, text="What did he build?", visitor="v-tester001", history=None):
    return client.post("/api/chat", json={"message": text, "history": history or [], "visitor": {"visitor_id": visitor}})


def events(response) -> list[tuple[str, dict]]:
    out = []
    for frame in response.text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in frame.split("\n") if ": " in line)
        out.append((lines.get("event"), json.loads(lines.get("data", "{}"))))
    return out


def test_chat_streams_tokens_then_done(chat_app):
    client, _ = chat_app
    got = events(ask(client))
    assert [e for e, _ in got] == ["token", "token", "done"]
    assert "".join(d["text"] for e, d in got if e == "token") == "Hi!"
    assert got[-1][1]["model"] == "groq:fake"


def test_chat_quota_is_enforced_with_retry_after(chat_app):
    client, _ = chat_app
    assert ask(client).status_code == 200 and ask(client).status_code == 200
    r = ask(client)
    assert r.status_code == 429 and int(r.headers["retry-after"]) > 0 and "wait" in r.json()["detail"]


def test_model_failure_reaches_the_visitor_as_an_error_event(chat_app):
    client, router = chat_app
    router.error = LLMError("The AI service is temporarily unavailable.")
    got = events(ask(client))
    assert ("error", {"detail": "The AI service is temporarily unavailable."}) in got and got[-1][0] == "done"


def test_oversized_history_is_trimmed_before_the_model(chat_app):
    client, router = chat_app
    history = [{"role": "user", "content": "q" * 1900}, {"role": "assistant", "content": "a" * 8000}] * 5
    assert ask(client, history=history).status_code == 200
    sent = router.seen[-1]
    replay = sum(len(m["content"]) for m in sent[1:-1])
    assert replay <= 12000 and sent[-1]["content"] == "What did he build?"


def test_blank_and_too_long_questions_are_rejected(chat_app):
    client, _ = chat_app
    assert ask(client, text="   ").status_code == 422
    assert ask(client, text="x" * 2001).status_code == 422
