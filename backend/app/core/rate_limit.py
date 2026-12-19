"""Per-IP rate limiting via slowapi.

A single shared Limiter keyed on the client's remote address. A default
limit applies to every route through the middleware in main.py; routes
that are expensive (chat, statement upload) add a tighter per-route limit
with the @limiter.limit decorator.

Limits read from settings so they can be tuned via env without code
changes (see Settings.rate_limit_*).
"""
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import settings

limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[settings.rate_limit_default],
)
