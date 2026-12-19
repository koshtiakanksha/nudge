"""Per-IP rate limiting wiring (Phase 1, item 3).

Verifies slowapi is correctly attached: once a route's limit is exceeded,
further requests from the same client get HTTP 429. Uses a minimal app
with a low limit so the test is fast and self-contained, rather than
driving the real chat flow 20+ times.
"""
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address


def _build_app(default_limit: str, route_limit: str | None = None):
    limiter = Limiter(key_func=get_remote_address, default_limits=[default_limit])
    app = FastAPI()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    app.add_middleware(SlowAPIMiddleware)

    if route_limit:
        @app.get("/ping")
        @limiter.limit(route_limit)
        async def ping(request: Request):
            return {"ok": True}
    else:
        @app.get("/ping")
        async def ping(request: Request):
            return {"ok": True}

    return app


def test_default_limit_returns_429_when_exceeded():
    app = _build_app("3/minute")
    client = TestClient(app)

    for _ in range(3):
        assert client.get("/ping").status_code == 200

    # The 4th request in the window is rejected.
    assert client.get("/ping").status_code == 429


def test_route_limit_is_tighter_than_default():
    app = _build_app("100/minute", route_limit="2/minute")
    client = TestClient(app)

    assert client.get("/ping").status_code == 200
    assert client.get("/ping").status_code == 200
    assert client.get("/ping").status_code == 429
