"""AI guard: kill switch, global spend cap, per-user daily caps
(Phase 1, item 3).

DB-backed, so these run against Postgres in CI and skip locally when
TEST_DATABASE_URL is unset (same pattern as the isolation tests).
"""
import uuid

import pytest

from app.core.config import settings
from app.services.ai_guard import ai_guard
from tests.conftest import requires_db

pytestmark = [requires_db, pytest.mark.asyncio]


@pytest.fixture
def restore_ai_settings():
    """Snapshot and restore the AI settings each test mutates."""
    saved = (
        settings.ai_enabled,
        settings.ai_daily_cost_limit_usd,
        settings.ai_user_daily_chat_limit,
    )
    yield
    (
        settings.ai_enabled,
        settings.ai_daily_cost_limit_usd,
        settings.ai_user_daily_chat_limit,
    ) = saved


async def test_kill_switch_blocks_all_calls(
    db_session_factory, restore_ai_settings
):
    settings.ai_enabled = False
    async with db_session_factory() as db:
        decision = await ai_guard.check(db, "chat", uuid.uuid4())
    assert not decision.allowed
    assert "kill switch" in decision.reason.lower()


async def test_call_allowed_by_default(db_session_factory, restore_ai_settings):
    settings.ai_enabled = True
    settings.ai_daily_cost_limit_usd = 10.0
    async with db_session_factory() as db:
        decision = await ai_guard.check(db, "chat", uuid.uuid4())
    assert decision.allowed


async def test_global_daily_spend_cap_blocks(
    db_session_factory, restore_ai_settings
):
    settings.ai_enabled = True
    # A cap so low the first recorded call exceeds it.
    settings.ai_daily_cost_limit_usd = 0.001
    user_id = uuid.uuid4()
    async with db_session_factory() as db:
        assert (await ai_guard.check(db, "chat", user_id)).allowed
        await ai_guard.record(db, "chat", user_id)
        after = await ai_guard.check(db, "chat", user_id)
    assert not after.allowed
    assert "spend cap" in after.reason.lower()


async def test_per_user_chat_cap_blocks_only_that_user(
    db_session_factory, restore_ai_settings
):
    settings.ai_enabled = True
    settings.ai_daily_cost_limit_usd = 1000.0  # don't trip the global cap
    settings.ai_user_daily_chat_limit = 2
    heavy_user = uuid.uuid4()
    other_user = uuid.uuid4()

    async with db_session_factory() as db:
        await ai_guard.record(db, "chat", heavy_user)
        await ai_guard.record(db, "chat", heavy_user)

        blocked = await ai_guard.check(db, "chat", heavy_user)
        assert not blocked.allowed
        assert "limit" in blocked.reason.lower()

        # A different user is unaffected by the first user's usage.
        assert (await ai_guard.check(db, "chat", other_user)).allowed


async def test_upload_and_chat_caps_are_counted_separately(
    db_session_factory, restore_ai_settings
):
    settings.ai_enabled = True
    settings.ai_daily_cost_limit_usd = 1000.0
    settings.ai_user_daily_chat_limit = 1
    user_id = uuid.uuid4()

    async with db_session_factory() as db:
        await ai_guard.record(db, "chat", user_id)
        # Chat is now capped, but an upload is a different action bucket.
        assert not (await ai_guard.check(db, "chat", user_id)).allowed
        assert (await ai_guard.check(db, "statement_upload", user_id)).allowed
