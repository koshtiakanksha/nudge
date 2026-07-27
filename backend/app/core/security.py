"""
Security helpers:
1. Fernet symmetric encryption for Plaid access tokens at rest.
2. Supabase JWT verification for authenticating API requests.

Modern Supabase projects use asymmetric JWT signing keys exposed through
a JWKS endpoint. Legacy HS256 verification remains available when
SUPABASE_JWT_SECRET is configured.

Local development falls back to a single development user only when
neither SUPABASE_URL nor SUPABASE_JWT_SECRET is configured.
"""
import time
import uuid
from typing import Any

import httpx
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_db
from app.models.user import User

security_scheme = HTTPBearer(auto_error=False)

JWKS_CACHE_TTL_SECONDS = 3600
_jwks_cache: dict[str, Any] | None = None
_jwks_cache_time = 0.0


# ---------------------------------------------------------------------------
# Token encryption: Plaid access tokens
# ---------------------------------------------------------------------------
def _get_fernet() -> Fernet | None:
    if not settings.token_encryption_key:
        return None

    return Fernet(settings.token_encryption_key.encode())


def encrypt_token(raw: str) -> str:
    fernet = _get_fernet()

    if fernet is None:
        # Development fallback only. Production must always configure
        # TOKEN_ENCRYPTION_KEY.
        return f"plaintext::{raw}"

    return fernet.encrypt(raw.encode()).decode()


def decrypt_token(stored: str) -> str:
    if stored.startswith("plaintext::"):
        return stored[len("plaintext::"):]

    fernet = _get_fernet()

    if fernet is None:
        raise RuntimeError(
            "TOKEN_ENCRYPTION_KEY not set but an encrypted token was found."
        )

    return fernet.decrypt(stored.encode()).decode()


# ---------------------------------------------------------------------------
# Auth: verify Supabase-issued JWTs
# ---------------------------------------------------------------------------
class CurrentUser:
    def __init__(self, id: uuid.UUID, email: str | None):
        self.id = id
        self.email = email


DEV_USER_ID = uuid.UUID("00000000-0000-0000-0000-000000000001")

# Process-local cache of users already ensured in the application database.
# Losing this cache on restart is safe; the insert is idempotent.
_ensured_user_ids: set[uuid.UUID] = set()


async def _ensure_user_row(
    db: AsyncSession,
    user_id: uuid.UUID,
    email: str | None,
) -> None:
    if user_id in _ensured_user_ids:
        return

    statement = (
        pg_insert(User)
        .values(
            id=user_id,
            email=email or f"{user_id}@local.test",
        )
        .on_conflict_do_nothing(index_elements=["id"])
    )

    await db.execute(statement)
    await db.commit()
    _ensured_user_ids.add(user_id)


def _jwks_url() -> str:
    return (
        f"{settings.supabase_url.rstrip('/')}"
        "/auth/v1/.well-known/jwks.json"
    )


async def _get_jwks(force_refresh: bool = False) -> dict[str, Any]:
    global _jwks_cache
    global _jwks_cache_time

    cache_is_fresh = (
        _jwks_cache is not None
        and time.monotonic() - _jwks_cache_time
        < JWKS_CACHE_TTL_SECONDS
    )

    if cache_is_fresh and not force_refresh:
        return _jwks_cache

    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(_jwks_url())
        response.raise_for_status()
        jwks = response.json()

    if not isinstance(jwks.get("keys"), list):
        raise JWTError("Supabase JWKS response did not contain keys")

    _jwks_cache = jwks
    _jwks_cache_time = time.monotonic()

    return jwks


def _find_signing_key(
    jwks: dict[str, Any],
    key_id: str | None,
) -> dict[str, Any] | None:
    if not key_id:
        return None

    return next(
        (
            key
            for key in jwks.get("keys", [])
            if key.get("kid") == key_id
        ),
        None,
    )


async def _decode_supabase_token(token: str) -> dict[str, Any]:
    try:
        header = jwt.get_unverified_header(token)
    except JWTError:
        raise
    except Exception as exc:
        raise JWTError("Invalid JWT header") from exc

    algorithm = header.get("alg")
    key_id = header.get("kid")

    # Compatibility for projects still issuing legacy HS256 tokens.
    if algorithm == "HS256":
        if not settings.supabase_jwt_secret:
            raise JWTError(
                "Legacy Supabase token received without a JWT secret"
            )

        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )

    if algorithm not in {"RS256", "ES256"}:
        raise JWTError("Unsupported Supabase JWT algorithm")

    if not settings.supabase_url:
        raise JWTError(
            "SUPABASE_URL is required for asymmetric JWT verification"
        )

    jwks = await _get_jwks()
    signing_key = _find_signing_key(jwks, key_id)

    # A signing-key rotation may introduce a new key before the cache expires.
    if signing_key is None:
        jwks = await _get_jwks(force_refresh=True)
        signing_key = _find_signing_key(jwks, key_id)

    if signing_key is None:
        raise JWTError("No matching Supabase signing key found")

    issuer = f"{settings.supabase_url.rstrip('/')}/auth/v1"

    return jwt.decode(
        token,
        signing_key,
        algorithms=[algorithm],
        audience="authenticated",
        issuer=issuer,
    )


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        security_scheme
    ),
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    auth_configured = bool(
        settings.supabase_url or settings.supabase_jwt_secret
    )

    # Local mock mode: no Supabase configuration means one development user.
    if not auth_configured:
        await _ensure_user_row(
            db,
            DEV_USER_ID,
            "dev@local.test",
        )
        return CurrentUser(
            id=DEV_USER_ID,
            email="dev@local.test",
        )

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token",
        )

    try:
        payload = await _decode_supabase_token(
            credentials.credentials
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable",
        ) from exc
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc

    subject = payload.get("sub")

    if not subject:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject",
        )

    try:
        user_id = uuid.UUID(subject)
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token contains an invalid subject",
        ) from exc

    email = payload.get("email")

    await _ensure_user_row(
        db,
        user_id,
        email,
    )

    return CurrentUser(
        id=user_id,
        email=email,
    )