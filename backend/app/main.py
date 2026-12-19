from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.router import api_router
from app.core.config import settings
from app.core.rate_limit import limiter


def _scrub_sentry_event(event, hint):
    """Strip financial detail before an event leaves for Sentry.

    Removes request bodies and cookies outright (they can carry chat
    messages, uploads and tokens) and drops local variables from stack
    frames (transaction descriptions/amounts live there). send_default_pii
    stays off, so Sentry also won't attach IPs or user data on its own.
    """
    request = event.get("request")
    if isinstance(request, dict):
        request.pop("data", None)
        request.pop("cookies", None)
        if isinstance(request.get("headers"), dict):
            request["headers"].pop("cookie", None)
            request["headers"].pop("authorization", None)

    exception = event.get("exception")
    if isinstance(exception, dict):
        for value in exception.get("values", []):
            stacktrace = value.get("stacktrace")
            if isinstance(stacktrace, dict):
                for frame in stacktrace.get("frames", []):
                    frame.pop("vars", None)

    return event


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Fail closed: in production, refuse to start with an unsafe config.
    settings.validate_production()

    if settings.sentry_dsn:
        import sentry_sdk

        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            traces_sample_rate=0.2,
            environment=settings.environment,
            send_default_pii=False,
            before_send=_scrub_sentry_event,
        )
    yield


app = FastAPI(
    title="Nudge API",
    description="Personal finance copilot — Plaid sync, AI budgeting, forecasting, anomaly detection, "
                "price intelligence, local deals, and conversational chat.",
    version="1.0.0",
    lifespan=lifespan,
)

# Per-IP rate limiting. The limiter on app.state is what the
# @limiter.limit route decorators look up; the middleware enforces the
# default limit on every route; the handler turns a breach into a 429.
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "environment": settings.environment,
        "mock_mode": {
            "plaid": not settings.plaid_configured,
            "claude": not settings.claude_configured,
            "supabase": not settings.supabase_configured,
        },
    }


@app.get("/")
async def root():
    return {"message": "Nudge API is running. See /docs for the interactive API explorer."}
