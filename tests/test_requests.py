"""What the server does with a request before any route sees it: which names it
answers to, and how much it will take."""

import asyncio
import io

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.exceptions import HTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend.main import BodyLimit, app, hosts_from
from backend.routes.transcribe import MAX_AUDIO_BYTES


def test_a_deployment_answers_to_its_name_and_to_its_own_computer():
    """The image's health check, and a proxy that passes no Host header on, ask
    for 127.0.0.1 whatever the public name is."""
    site = FastAPI()
    site.add_middleware(
        TrustedHostMiddleware, allowed_hosts=hosts_from("township.example.org, *.example.net")
    )
    site.get("/")(lambda: "ok")
    client = TestClient(site)

    def answers(host: str) -> bool:
        return client.get("/", headers={"Host": host}).status_code == 200

    names = ("township.example.org", "www.example.net", "127.0.0.1:8000", "localhost:8001")
    assert all(answers(name) for name in names)
    assert not answers("evil.example")
    assert hosts_from("") == hosts_from("localhost,127.0.0.1") == ["localhost", "127.0.0.1"]


def test_an_upload_too_large_is_refused_before_it_is_read(monkeypatch):
    """The framework writes a whole upload to disk before a route is called."""
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    client = TestClient(app)

    def send(size: int):
        return client.post(
            "/api/transcribe", files={"audio": ("talk.webm", io.BytesIO(b"x" * size))}
        )

    refused = send(MAX_AUDIO_BYTES + 2 * 1024 * 1024)
    assert (refused.status_code, refused.json()) == (413, {"error": "too_large"})
    # One that fits gets as far as the route, which has no key to use.
    assert send(1000).status_code == 503


def test_a_body_sent_in_pieces_is_counted_as_it_comes():
    """No length is declared with those, so there is nothing to look up."""
    taken = []

    async def route(_scope, receive, _send):
        while (message := await receive()).get("more_body"):
            taken.append(len(message["body"]))

    async def pieces():
        return {"type": "http.request", "body": b"x" * 40, "more_body": True}

    async def send(_message):
        raise AssertionError("nothing is sent from here")

    with pytest.raises(HTTPException) as refused:
        asyncio.run(BodyLimit(route, limit=100)({"type": "http", "headers": []}, pieces, send))
    assert refused.value.status_code == 413
    assert taken == [40, 40]
