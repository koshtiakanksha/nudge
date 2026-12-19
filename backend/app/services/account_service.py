"""Account data export and deletion (Phase 1, item 4).

Deletion removes every row a user owns, in foreign-key-safe order
(children before parents), then the user row, then the Supabase auth user.
Export returns the same data as a single JSON structure.

Keep the table list here in sync with any new user-owned model. The
isolation tests (tests/test_user_isolation.py) and the deletion test
(tests/test_account_deletion.py) both guard against a table being missed.
"""
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.affordability import AffordabilityCheck
from app.models.ai_usage import AIUsage
from app.models.anomaly import Anomaly
from app.models.budget import Budget
from app.models.budget_category import BudgetCategory
from app.models.budget_recommendation import BudgetRecommendation
from app.models.category_rule import CategoryRule
from app.models.chat_message import ChatMessage
from app.models.plaid_item import PlaidItem
from app.models.price_watch import PriceWatch
from app.models.recurring_expense import RecurringExpense
from app.models.statement import StatementUpload
from app.models.transaction import Transaction
from app.models.user import User
from app.services.supabase_admin import delete_auth_user

# Tables owning user rows, ordered so children are deleted before the
# parents they reference. anomalies -> transactions -> statement_uploads is
# the only cross-table FK chain; the rest reference only users.id.
_DELETION_ORDER = [
    Anomaly,            # FK -> transactions
    Transaction,        # FK -> statement_uploads
    StatementUpload,
    AffordabilityCheck,
    BudgetCategory,
    Budget,
    BudgetRecommendation,
    CategoryRule,
    ChatMessage,
    PlaidItem,
    PriceWatch,
    RecurringExpense,
    AIUsage,            # user-scoped by UUID, no FK; order irrelevant
]

# Tables exported for the user's data download, with the key each appears
# under in the export payload.
_EXPORT_TABLES = {
    "transactions": Transaction,
    "statements": StatementUpload,
    "budgets": Budget,
    "budget_categories": BudgetCategory,
    "budget_recommendations": BudgetRecommendation,
    "category_rules": CategoryRule,
    "chat_messages": ChatMessage,
    "anomalies": Anomaly,
    "affordability_checks": AffordabilityCheck,
    "recurring_expenses": RecurringExpense,
    "price_watches": PriceWatch,
    "plaid_items": PlaidItem,
}


def _row_to_dict(row) -> dict:
    return {
        col.name: getattr(row, col.name)
        for col in row.__table__.columns
    }


async def export_user_data(db: AsyncSession, user_id: UUID) -> dict:
    """Return everything stored about the user as a JSON-serializable dict."""
    user = (
        await db.execute(select(User).where(User.id == user_id))
    ).scalar_one_or_none()

    export: dict = {
        "user": _row_to_dict(user) if user else None,
    }

    for key, model in _EXPORT_TABLES.items():
        rows = (
            await db.execute(select(model).where(model.user_id == user_id))
        ).scalars().all()
        export[key] = [_row_to_dict(r) for r in rows]

    return export


async def delete_user_account(db: AsyncSession, user_id: UUID) -> dict[str, int]:
    """Delete all of the user's data, the user row, and the auth user.

    Returns a count of rows removed per table, for the response and for
    tests to assert against.
    """
    counts: dict[str, int] = {}

    for model in _DELETION_ORDER:
        result = await db.execute(
            delete(model).where(model.user_id == user_id)
        )
        counts[model.__tablename__] = result.rowcount or 0

    user_result = await db.execute(delete(User).where(User.id == user_id))
    counts["users"] = user_result.rowcount or 0

    await db.commit()

    # Best-effort: remove the Supabase auth user so the account can't sign
    # back in. A failure here is logged, not raised; the data is already
    # gone, which is the part that matters for privacy.
    delete_auth_user(user_id)

    return counts
