"""Endpoint behavior under AI caps and kill switch (Phase 1, item 3).

- Chat degrades to a deterministic reply when AI is unavailable (never
  errors the request).
- Statement upload is refused with 429 once the per-user daily cap is hit.

DB-backed; skips locally without TEST_DATABASE_URL.
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_db
from app.main import app as fastapi_app
from app.models.user import User
from app.services.ai_guard import ai_guard
from tests.conftest import requires_db

pytestmark = [requires_db, pytest.mark.asyncio]

USER_ID = uuid.UUID("cccccccc-cccc-cccc-cccc-cccccccccccc")


@pytest.fixture
def restore_ai_settings():
    saved = (settings.ai_enabled, settings.ai_user_daily_upload_limit)
    yield
    settings.ai_enabled, settings.ai_user_daily_upload_limit = saved


@pytest.fixture
async def user_client(db_session_factory):
    async with db_session_factory() as session:
        session.add(User(id=USER_ID, email="cap-user@example.com"))
        await session.commit()

    async def _override_get_db():
        async with db_session_factory() as session:
            yield session

    def _override_get_current_user():
        return CurrentUser(id=USER_ID, email="cap-user@example.com")

    fastapi_app.dependency_overrides[get_db] = _override_get_db
    fastapi_app.dependency_overrides[get_current_user] = _override_get_current_user
    try:
        yield TestClient(fastapi_app)
    finally:
        fastapi_app.dependency_overrides.pop(get_db, None)
        fastapi_app.dependency_overrides.pop(get_current_user, None)


async def test_chat_degrades_gracefully_when_ai_disabled(
    user_client, restore_ai_settings
):
    settings.ai_enabled = False
    resp = user_client.post("/api/v1/chat", json={"message": "how much have I spent?"})
    assert resp.status_code == 200
    assert resp.json()["reply"]  # a deterministic reply, not an error


async def test_chat_rejects_overlong_message(user_client):
    resp = user_client.post("/api/v1/chat", json={"message": "x" * 5000})
    assert resp.status_code == 422


async def test_upload_refused_once_daily_cap_reached(
    user_client, db_session_factory, restore_ai_settings
):
    settings.ai_enabled = True
    settings.ai_user_daily_upload_limit = 1

    # Consume the single allowed upload for today.
    async with db_session_factory() as db:
        await ai_guard.record(db, "statement_upload", USER_ID)

    resp = user_client.post(
        "/api/v1/statements/upload",
        files={"file": ("s.csv", b"date,amount\n2027-01-01,-5\n", "text/csv")},
        data={"statement_month": "2027-01-01"},
    )
    assert resp.status_code == 429
