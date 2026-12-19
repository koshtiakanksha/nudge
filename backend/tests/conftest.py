import os
import uuid
from datetime import date, timedelta

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

# Importing the models package registers every table on Base.metadata so
# that create_all builds the full schema. Import it before binding the
# FastAPI instance so the `app.models` import can't shadow the name.
import app.models  # noqa: F401
from app.main import app as fastapi_app
from app.db.session import Base, get_db
from app.core.security import CurrentUser, get_current_user
from app.models.anomaly import Anomaly
from app.models.budget import Budget
from app.models.chat_message import ChatMessage
from app.models.statement import StatementUpload
from app.models.transaction import Transaction
from app.models.user import User


@pytest.fixture
def client():
    return TestClient(fastapi_app)


# ---------------------------------------------------------------------------
# Real-Postgres fixtures for multi-user isolation tests.
#
# These require a running Postgres pointed at by TEST_DATABASE_URL (an
# async SQLAlchemy URL, e.g.
#   postgresql+asyncpg://postgres:postgres@localhost:5432/nudge_test
# ). CI provides one via a Postgres service container. When the variable
# is unset the dependent tests skip, so the local suite stays green
# without a database.
# ---------------------------------------------------------------------------
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")

requires_db = pytest.mark.skipif(
    not TEST_DATABASE_URL,
    reason="TEST_DATABASE_URL is not set (no test Postgres available)",
)

# Two fixed user ids so tests can assert ownership deterministically.
USER_A_ID = uuid.UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
USER_B_ID = uuid.UUID("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb")


@pytest_asyncio.fixture
async def db_engine():
    """A fresh schema on the test database for each test, dropped after.

    NullPool means every session checkout opens a new asyncpg connection
    on whatever event loop is currently running. The async fixtures run on
    pytest-asyncio's loop while the sync TestClient drives the app on its
    own portal loop; a pooled connection bound to one loop can't be used
    from the other, so NullPool avoids that cross-loop reuse.
    """
    engine = create_async_engine(
        TEST_DATABASE_URL, future=True, poolclass=NullPool
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()


@pytest_asyncio.fixture
async def db_session_factory(db_engine):
    return async_sessionmaker(
        bind=db_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


async def _seed_user_data(
    session: AsyncSession, user_id: uuid.UUID, tag: str
) -> None:
    """Give a user one row in each isolation-relevant table.

    `tag` makes every row traceable to its owner so a leak is obvious.

    Rows are flushed in foreign-key order (user -> statement -> transaction
    -> dependents). Postgres enforces FKs during the flush, and SQLAlchemy
    batches inserts by table, so a parent must be flushed before its
    children or the insert is rejected.
    """
    session.add(
        User(
            id=user_id,
            email=f"{tag}@example.com",
            monthly_income=2000,
            spend_ceiling=1500,
            onboarding_complete=True,
        )
    )
    await session.flush()

    statement = StatementUpload(
        id=uuid.uuid4(),
        user_id=user_id,
        file_name=f"{tag}-statement.pdf",
        file_type="pdf",
        statement_month=date.today().replace(day=1),
        bank_name=f"{tag}-bank",
        status="processed",
    )
    session.add(statement)
    await session.flush()

    txn = Transaction(
        id=uuid.uuid4(),
        user_id=user_id,
        plaid_transaction_id=f"{tag}-txn-1",
        amount=-42.50,
        date=date.today() - timedelta(days=3),
        merchant_name=f"{tag}-merchant",
        nudge_category="Dining",
        statement_id=statement.id,
    )
    session.add(txn)
    await session.flush()

    session.add(
        Budget(
            id=uuid.uuid4(),
            user_id=user_id,
            month=date.today().replace(day=1),
            allocations={"Dining": {"allocated": 300, "spent": 42, "is_non_neg": False}},
            total_allocated=300,
            income_estimate=2000,
        )
    )

    session.add(
        ChatMessage(
            id=uuid.uuid4(),
            user_id=user_id,
            role="user",
            content=f"{tag} secret chat message",
        )
    )

    session.add(
        Anomaly(
            id=uuid.uuid4(),
            user_id=user_id,
            transaction_id=txn.id,
            anomaly_score=0.9,
            merchant_name=f"{tag}-merchant",
            amount=-42.50,
            explanation=f"{tag} anomaly explanation",
        )
    )


@pytest_asyncio.fixture
async def seeded_users(db_session_factory):
    """Seed users A and B, each owning a full set of rows."""
    async with db_session_factory() as session:
        await _seed_user_data(session, USER_A_ID, "alice")
        await _seed_user_data(session, USER_B_ID, "bob")
        await session.commit()
    return {"a": USER_A_ID, "b": USER_B_ID}


@pytest.fixture
def isolation_client(db_session_factory, seeded_users):
    """A TestClient where the authenticated user is chosen per request by
    an ``X-Test-User`` header ("a" or "b"), and the DB is the test session.

    Every route's real ``WHERE user_id == current.id`` filter runs against
    real Postgres with two real users, so the test proves isolation
    end-to-end rather than mocking the query layer.
    """
    from starlette.requests import Request

    async def _override_get_db():
        async with db_session_factory() as session:
            yield session

    def _override_get_current_user(request: Request) -> CurrentUser:
        which = request.headers.get("X-Test-User", "a")
        user_id = seeded_users["b"] if which == "b" else seeded_users["a"]
        tag = "bob" if which == "b" else "alice"
        return CurrentUser(id=user_id, email=f"{tag}@example.com")

    fastapi_app.dependency_overrides[get_db] = _override_get_db
    fastapi_app.dependency_overrides[get_current_user] = _override_get_current_user
    try:
        yield TestClient(fastapi_app)
    finally:
        fastapi_app.dependency_overrides.pop(get_db, None)
        fastapi_app.dependency_overrides.pop(get_current_user, None)
