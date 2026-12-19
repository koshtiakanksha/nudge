"""Account deletion and export (Phase 1, item 4).

Deletion must remove every row the user owns across all tables and leave
other users untouched. Export must return the user's own data. DB-backed;
skips locally without TEST_DATABASE_URL.
"""
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.security import CurrentUser, get_current_user
from app.db.session import get_db
from app.main import app as fastapi_app
from app.models.user import User
from app.services.account_service import (
    _DELETION_ORDER,
    delete_user_account,
    export_user_data,
)
from tests.conftest import USER_A_ID, USER_B_ID
from tests.conftest import requires_db

pytestmark = [requires_db, pytest.mark.asyncio]


async def _count_rows_for(db, user_id) -> int:
    """Total rows this user owns across every FK-bearing table."""
    total = 0
    for model in _DELETION_ORDER:
        n = await db.scalar(
            select(func.count()).select_from(model).where(model.user_id == user_id)
        )
        total += int(n or 0)
    return total


async def test_deletion_removes_all_of_users_rows(
    db_session_factory, seeded_users
):
    async with db_session_factory() as db:
        # Alice starts with data in several tables.
        assert await _count_rows_for(db, USER_A_ID) > 0

        counts = await delete_user_account(db, USER_A_ID)

    assert counts["users"] == 1
    # Something was actually deleted from the owned tables.
    assert sum(v for k, v in counts.items() if k != "users") > 0

    async with db_session_factory() as db:
        assert await _count_rows_for(db, USER_A_ID) == 0
        remaining_users = await db.scalar(select(func.count()).select_from(User))
        # Only Bob's user row remains.
        assert int(remaining_users) == 1


async def test_deletion_leaves_other_users_data_intact(
    db_session_factory, seeded_users
):
    async with db_session_factory() as db:
        bob_before = await _count_rows_for(db, USER_B_ID)
        await delete_user_account(db, USER_A_ID)

    async with db_session_factory() as db:
        bob_after = await _count_rows_for(db, USER_B_ID)

    assert bob_before > 0
    assert bob_after == bob_before


async def test_deletion_removes_ai_usage_rows(db_session_factory, seeded_users):
    from app.models.ai_usage import AIUsage
    from app.services.ai_guard import ai_guard

    async with db_session_factory() as db:
        await ai_guard.record(db, "chat", USER_A_ID)
        await ai_guard.record(db, "chat", USER_A_ID)

        before = await db.scalar(
            select(func.count()).select_from(AIUsage).where(AIUsage.user_id == USER_A_ID)
        )
        assert int(before) == 2

        await delete_user_account(db, USER_A_ID)

    async with db_session_factory() as db:
        after = await db.scalar(
            select(func.count()).select_from(AIUsage).where(AIUsage.user_id == USER_A_ID)
        )
    assert int(after) == 0


async def test_export_returns_users_data(db_session_factory, seeded_users):
    async with db_session_factory() as db:
        data = await export_user_data(db, USER_A_ID)

    assert data["user"]["email"] == "alice@example.com"
    assert len(data["transactions"]) == 1
    assert data["transactions"][0]["merchant_name"] == "alice-merchant"
    assert len(data["statements"]) == 1
    assert len(data["chat_messages"]) == 1
    assert len(data["anomalies"]) == 1
    # No leakage of Bob's data.
    assert "bob" not in str(data).lower()


# --- endpoint-level checks ---
@pytest.fixture
def me_client(db_session_factory, seeded_users):
    async def _override_get_db():
        async with db_session_factory() as session:
            yield session

    def _override_get_current_user():
        return CurrentUser(id=USER_A_ID, email="alice@example.com")

    fastapi_app.dependency_overrides[get_db] = _override_get_db
    fastapi_app.dependency_overrides[get_current_user] = _override_get_current_user
    try:
        yield TestClient(fastapi_app)
    finally:
        fastapi_app.dependency_overrides.pop(get_db, None)
        fastapi_app.dependency_overrides.pop(get_current_user, None)


def test_export_endpoint_downloads_json(me_client):
    resp = me_client.get("/api/v1/users/me/export")
    assert resp.status_code == 200
    assert "attachment" in resp.headers.get("content-disposition", "")
    body = resp.json()
    assert body["user"]["email"] == "alice@example.com"


def test_delete_endpoint_removes_account(me_client):
    resp = me_client.delete("/api/v1/users/me")
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["deleted"] is True
    assert payload["rows_deleted"]["users"] == 1

    # A second export now shows no user data.
    after = me_client.get("/api/v1/users/me/export").json()
    # get_me-style auto-create doesn't run on export, so user is None.
    assert after["user"] is None
    assert after["transactions"] == []
