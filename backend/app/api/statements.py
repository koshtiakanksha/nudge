import json
import uuid
from datetime import date, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user
from app.db.session import get_db
from app.services.ai_guard import ai_guard
from app.models.anomaly import Anomaly
from app.models.budget import Budget
from app.models.budget_category import BudgetCategory
from app.models.budget_recommendation import BudgetRecommendation
from app.models.category_rule import CategoryRule
from app.models.recurring_expense import RecurringExpense
from app.models.statement import StatementUpload
from app.models.transaction import Transaction
from app.services.category_role_service import is_non_negotiable, roles_for_categories
from app.schemas.statements import (
    AnomalyStatusUpdate,
    BudgetRecommendationOut,
    BulkTransactionUpdate,
    RecurringExpenseOut,
    SaveGeneratedBudgetRequest,
    SmartBudgetOut,
    SpendingSummaryOut,
    StatementAnomalyOut,
    StatementTransactionOut,
    StatementUploadOut,
    StatementUploadResponse,
    TransactionReviewUpdate,
)
from app.services.statement_analysis_service import statement_analysis_service as analyzer

router = APIRouter(tags=["statements"])


@router.post("/statements/upload", response_model=StatementUploadResponse)
@limiter.limit(settings.rate_limit_upload)
async def upload_statement(
    request: Request,
    file: UploadFile = File(...),
    bank_name: str | None = Form(None),
    statement_month: date = Form(...),
    mapping: str | None = Form(None),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Per-user daily upload cap and global AI controls. Uploads trigger
    # Claude-backed categorization downstream, so a hit here means refuse
    # the upload (unlike chat, there's no cheap deterministic fallback for
    # the whole upload flow).
    guard = await ai_guard.check(db, "statement_upload", current.id)
    if not guard.allowed:
        raise HTTPException(status_code=429, detail=guard.reason)

    content = await file.read()
    try:
        file_type = analyzer["validate_upload"](file.filename or "statement", len(content)).removeprefix(".")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    statement = StatementUpload(
        user_id=current.id,
        file_name=file.filename or "statement",
        file_type=file_type,
        bank_name=bank_name,
        statement_month=statement_month.replace(day=1),
        status="uploaded",
    )
    db.add(statement)
    await db.flush()

    rules = await _category_rules(db, current.id)
    try:
        mapping_data = json.loads(mapping) if mapping else None
        parsed = analyzer["parse_statement_bytes"](statement.file_name, content, rules, mapping_data)
    except ValueError as exc:
        statement.status = "failed"
        statement.error_message = str(exc)
        await db.commit()
        await db.refresh(statement)
        return StatementUploadResponse(statement=statement, parsed_count=0, needs_mapping="mapping" in str(exc).lower(), message=str(exc))

    for item in parsed:
        db.add(
            Transaction(
                user_id=current.id,
                plaid_transaction_id=f"statement-{statement.id}-{uuid.uuid4().hex}",
                statement_id=statement.id,
                amount=item.amount,
                date=item.date,
                merchant_name=item.merchant_name,
                category=item.category,
                nudge_category=item.category,
                subcategory=None,
                transaction_type=item.transaction_type,
                raw_description=item.raw_description,
                confidence_score=item.confidence_score,
                raw_data=item.raw_data,
                currency=item.currency,
                account_id=bank_name,
            )
        )
    statement.status = "parsed"
    await db.commit()
    await db.refresh(statement)
    await ai_guard.record(db, "statement_upload", current.id)
    return StatementUploadResponse(
        statement=statement,
        parsed_count=len(parsed),
        message=f"Parsed {len(parsed)} transactions. Review them before saving.",
    )


@router.get("/statements", response_model=list[StatementUploadOut])
async def list_statements(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(StatementUpload).where(StatementUpload.user_id == current.id).order_by(StatementUpload.upload_date.desc()))
    return result.scalars().all()


@router.get("/statements/{statement_id}", response_model=StatementUploadOut)
async def get_statement(statement_id: uuid.UUID, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    statement = await _get_statement(db, current.id, statement_id)
    return statement


@router.delete("/statements/{statement_id}")
async def delete_statement(statement_id: uuid.UUID, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    statement = await _get_statement(db, current.id, statement_id)
    await db.execute(delete(Anomaly).where(Anomaly.user_id == current.id, Anomaly.transaction_id.in_(select(Transaction.id).where(Transaction.statement_id == statement.id))))
    await db.execute(delete(Transaction).where(Transaction.user_id == current.id, Transaction.statement_id == statement.id))
    await db.delete(statement)
    await db.commit()
    return {"deleted": True}


@router.post("/statements/{statement_id}/parse", response_model=StatementUploadOut)
async def mark_statement_for_reupload(statement_id: uuid.UUID, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    statement = await _get_statement(db, current.id, statement_id)
    if statement.status == "failed":
        return statement
    statement.status = "parsed"
    await db.commit()
    await db.refresh(statement)
    return statement


@router.get("/statements/{statement_id}/transactions", response_model=list[StatementTransactionOut])
async def statement_transactions(statement_id: uuid.UUID, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    await _get_statement(db, current.id, statement_id)
    result = await db.execute(select(Transaction).where(Transaction.user_id == current.id, Transaction.statement_id == statement_id).order_by(Transaction.date.desc()))
    return [_txn_out(t) for t in result.scalars().all()]


@router.patch("/transactions/{transaction_id}", response_model=StatementTransactionOut)
async def patch_statement_transaction(transaction_id: uuid.UUID, payload: TransactionReviewUpdate, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Transaction).where(Transaction.user_id == current.id, Transaction.id == transaction_id))
    txn = result.scalar_one_or_none()
    if txn is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    data = payload.model_dump(exclude_unset=True)
    apply_to_similar = data.pop("apply_to_similar", False)
    for field, value in data.items():
        setattr(txn, field, value)
    if apply_to_similar and payload.nudge_category:
        await _save_category_rule(db, current.id, txn.merchant_name or txn.raw_description, payload.nudge_category)
    await db.commit()
    await db.refresh(txn)
    return _txn_out(txn)


@router.post("/transactions/bulk-update")
async def bulk_update_transactions(payload: BulkTransactionUpdate, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Transaction).where(Transaction.user_id == current.id, Transaction.id.in_(payload.transaction_ids)))
    txns = result.scalars().all()
    for txn in txns:
        if payload.nudge_category is not None:
            txn.nudge_category = payload.nudge_category
            if payload.apply_to_similar:
                await _save_category_rule(db, current.id, txn.merchant_name or txn.raw_description, payload.nudge_category)
        if payload.is_ignored is not None:
            txn.is_ignored = payload.is_ignored
        if payload.is_recurring is not None:
            txn.is_recurring = payload.is_recurring
    await db.commit()
    return {"updated": len(txns)}


@router.post("/statements/review/save")
async def save_reviewed_transactions(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(StatementUpload).where(StatementUpload.user_id == current.id, StatementUpload.status == "parsed"))
    statements = result.scalars().all()
    for statement in statements:
        statement.status = "reviewed"
    txns = await _all_user_transactions(db, current.id)
    await _persist_recurring_and_anomalies(db, current.id, txns)
    await db.commit()
    return {"reviewed_statements": len(statements)}


async def _all_user_transactions(db: AsyncSession, user_id) -> list[Transaction]:
    """
    All of a user's transactions, regardless of whether they came from a
    Plaid sync or an uploaded statement. This used to filter to
    statement_id IS NOT NULL only, which meant every endpoint using it
    (recurring detection, spending summary, category/merchant totals,
    trends, insights) was silently blind to any bank-linked data -- a
    user who connected a bank and never uploaded a PDF statement would
    see "no recurring expenses detected" regardless of how much real
    transaction history existed.
    """
    result = await db.execute(select(Transaction).where(Transaction.user_id == user_id).order_by(Transaction.date.asc()))
    return result.scalars().all()


def _filter_by_period(txns: list, year: int | None, month: int | None) -> list:
    """Was: every /spending/* endpoint always operated over a user's
    entire transaction history with no way to look at a specific month
    or year -- the analysis dashboard could only ever show "all time".
    month without year is treated as "that month, most recent year with
    data" is NOT supported here (ambiguous) -- month requires year."""
    if year is None:
        return txns
    filtered = [t for t in txns if t.date.year == year]
    if month is not None:
        filtered = [t for t in filtered if t.date.month == month]
    return filtered


@router.get("/spending/summary", response_model=SpendingSummaryOut)
async def spending_summary(
    year: int | None = Query(None),
    month: int | None = Query(None),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    all_txns = await _all_user_transactions(db, current.id)
    txns = _filter_by_period(all_txns, year, month)
    summary = analyzer["summarize_transactions"](txns)
    if year is not None:
        # Was: computed month-over-month predictions unconditionally --
        # meaningless when the user has already filtered down to one
        # specific period; only makes sense for the unfiltered, all-time
        # view where there's a "next month" to predict.
        summary["prediction_message"] = "Predictions are only shown for the all-time view -- clear the period filter to see them."
        return summary
    trends = analyzer["monthly_trends"](txns)
    if summary["months_of_history"] < 2:
        summary["prediction_message"] = "Not enough history yet. Link a bank account or upload statements covering at least 2-3 months for better predictions."
    else:
        recent = trends[-3:]
        weights = [1, 2, 3][-len(recent):]
        weight_sum = sum(weights)
        summary["expected_next_month_spending"] = round(sum(t["spending"] * w for t, w in zip(recent, weights)) / weight_sum, 2)
        summary["expected_next_month_income"] = round(sum(t["income"] * w for t, w in zip(recent, weights)) / weight_sum, 2)
        summary["cash_left_after_predicted_expenses"] = round(summary["expected_next_month_income"] - summary["expected_next_month_spending"], 2)
    return summary


@router.get("/spending/categories")
async def spending_categories(
    year: int | None = Query(None),
    month: int | None = Query(None),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    txns = _filter_by_period(await _all_user_transactions(db, current.id), year, month)
    return analyzer["category_totals"](txns)


@router.get("/spending/merchants")
async def spending_merchants(
    year: int | None = Query(None),
    month: int | None = Query(None),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    txns = _filter_by_period(await _all_user_transactions(db, current.id), year, month)
    return analyzer["merchant_totals"](txns)


@router.get("/spending/trends")
async def spending_trends(
    year: int | None = Query(None),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # month is deliberately not accepted here -- trends is already a
    # monthly time series, so "month" would collapse it to one point.
    txns = _filter_by_period(await _all_user_transactions(db, current.id), year, None)
    return analyzer["monthly_trends"](txns)


@router.get("/spending/available-periods")
async def spending_available_periods(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Distinct (year, month) pairs the user actually has transactions
    for, so the frontend filter only ever offers periods with real
    data instead of a fixed dropdown that might be entirely empty."""
    txns = await _all_user_transactions(db, current.id)
    periods = sorted({(t.date.year, t.date.month) for t in txns}, reverse=True)
    return [{"year": y, "month": m} for y, m in periods]


@router.get("/spending/budget-comparison")
async def budget_comparison(
    year: int | None = Query(None),
    month: int | None = Query(None),
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Actual spend vs. what was budgeted, per category, for a given
    month (defaults to the current month). Reuses category_totals for
    actuals and reads the persisted Budget row for allocations -- no
    new allocation logic, just pairing two things that already exist
    but were never shown side by side.
    """
    target = date(year, month, 1) if year and month else date.today().replace(day=1)
    month_start = target.replace(day=1)
    next_month = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)

    txns = await _all_user_transactions(db, current.id)
    period_txns = [t for t in txns if month_start <= t.date < next_month]
    actuals = {row["category"]: row["amount"] for row in analyzer["category_totals"](period_txns)}

    budget_result = await db.execute(select(Budget).where(Budget.user_id == current.id, Budget.month == month_start))
    budget = budget_result.scalar_one_or_none()
    allocated = {cat: alloc.get("allocated", 0) for cat, alloc in (budget.allocations or {}).items()} if budget else {}

    categories = sorted(set(actuals.keys()) | set(allocated.keys()))
    return {
        "month": month_start,
        "has_budget": budget is not None,
        "categories": [
            {
                "category": cat,
                "allocated": round(allocated.get(cat, 0), 2),
                "actual": round(actuals.get(cat, 0), 2),
            }
            for cat in categories
        ],
    }


@router.get("/insights")
async def insights(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    return analyzer["insights"](await _all_user_transactions(db, current.id))


@router.get("/recurring-expenses", response_model=list[RecurringExpenseOut])
async def recurring_expenses(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(RecurringExpense).where(RecurringExpense.user_id == current.id).order_by(RecurringExpense.amount.desc()))
    persisted = result.scalars().all()
    if persisted:
        return persisted
    return analyzer["detect_recurring"](await _all_user_transactions(db, current.id))


@router.get("/statement-anomalies", response_model=list[StatementAnomalyOut])
async def statement_anomalies(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Anomaly).where(Anomaly.user_id == current.id).order_by(Anomaly.created_at.desc()))
    return [
        StatementAnomalyOut(
            id=a.id,
            transaction_id=a.transaction_id,
            anomaly_type=a.anomaly_type,
            explanation=a.explanation or a.ai_context or "This looks different from your usual pattern.",
            severity=a.severity,
            user_status=a.user_status,
            merchant_name=a.merchant_name,
            amount=float(a.amount),
        )
        for a in result.scalars().all()
    ]


@router.patch("/statement-anomalies/{anomaly_id}", response_model=StatementAnomalyOut)
async def update_statement_anomaly(anomaly_id: uuid.UUID, payload: AnomalyStatusUpdate, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Anomaly).where(Anomaly.user_id == current.id, Anomaly.id == anomaly_id))
    anomaly = result.scalar_one_or_none()
    if anomaly is None:
        raise HTTPException(status_code=404, detail="Anomaly not found")
    anomaly.user_status = payload.user_status
    anomaly.user_marked_intentional = payload.user_status == "confirmed"
    await db.commit()
    await db.refresh(anomaly)
    return StatementAnomalyOut(id=anomaly.id, transaction_id=anomaly.transaction_id, anomaly_type=anomaly.anomaly_type, explanation=anomaly.explanation or anomaly.ai_context or "", severity=anomaly.severity, user_status=anomaly.user_status, merchant_name=anomaly.merchant_name, amount=float(anomaly.amount))


@router.post("/budget/generate-from-history", response_model=SmartBudgetOut)
async def generate_budget_from_history(current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    today = date.today()
    target_month = (today.replace(day=1))
    result = analyzer["budget_recommendations"](await _all_user_transactions(db, current.id), target_month)
    await db.execute(delete(BudgetRecommendation).where(BudgetRecommendation.user_id == current.id, BudgetRecommendation.month == target_month))
    for rec in result["recommendations"]:
        db.add(BudgetRecommendation(user_id=current.id, month=target_month, category=rec["category"], recommended_amount=rec["recommended_amount"], reasoning=rec["reasoning"], confidence_score=rec["confidence_score"]))
    await db.commit()
    if result["not_enough_history"]:
        result["warnings"].append("Not enough history yet. Upload at least 2 to 3 months of statements for better predictions.")
    return result


async def _non_negotiables_for(db: AsyncSession, user_id, categories: list[str]) -> set[str]:
    """
    Was: a hardcoded set of 3 literal category names ({"Rent",
    "Utilities", "Debt Payments"}) -- a THIRD different hardcoded
    non-negotiables list in this codebase (budgets.py had its own
    4-name set before Step 2 fixed it; this is the statement-upload
    save path's independent copy of the same bug). Now reads the same
    BudgetCategory rows and role logic budgets.py already uses.
    """
    result = await db.execute(select(BudgetCategory).where(BudgetCategory.user_id == user_id))
    category_types = {c.name: c.category_type for c in result.scalars().all()}
    roles = roles_for_categories(categories, category_types)
    return {cat for cat, role in roles.items() if is_non_negotiable(role)}


@router.post("/budget/save")
async def save_generated_budget(payload: SaveGeneratedBudgetRequest, current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    non_negotiables = await _non_negotiables_for(db, current.id, [r.category for r in payload.recommendations])
    allocations = {r.category: {"allocated": r.recommended_amount, "spent": 0, "is_non_neg": r.category in non_negotiables} for r in payload.recommendations}
    budget = Budget(user_id=current.id, month=payload.month.replace(day=1), allocations=allocations, total_allocated=sum(r.recommended_amount for r in payload.recommendations), total_budget=payload.total_budget, income_estimate=payload.income_estimate, generated_by_ai=True, generated_from_statement=True, ai_reasoning="Generated from uploaded statement history.")
    db.add(budget)
    await db.commit()
    await db.refresh(budget)
    return {"id": budget.id, "saved": True}


async def _get_statement(db: AsyncSession, user_id, statement_id: uuid.UUID) -> StatementUpload:
    result = await db.execute(select(StatementUpload).where(StatementUpload.id == statement_id, StatementUpload.user_id == user_id))
    statement = result.scalar_one_or_none()
    if statement is None:
        raise HTTPException(status_code=404, detail="Statement not found")
    return statement


async def _category_rules(db: AsyncSession, user_id) -> dict[str, str]:
    result = await db.execute(select(CategoryRule).where(CategoryRule.user_id == user_id))
    return {r.merchant_key: r.category for r in result.scalars().all()}


async def _save_category_rule(db: AsyncSession, user_id, merchant: str | None, category: str) -> None:
    key = analyzer["merchant_key"](merchant)
    result = await db.execute(select(CategoryRule).where(CategoryRule.user_id == user_id, CategoryRule.merchant_key == key))
    rule = result.scalar_one_or_none()
    if rule:
        rule.category = category
    else:
        db.add(CategoryRule(user_id=user_id, merchant_key=key, category=category))


def _txn_out(t: Transaction) -> StatementTransactionOut:
    return StatementTransactionOut(
        id=t.id,
        transaction_id=t.plaid_transaction_id,
        date=t.date,
        description=t.raw_description or t.merchant_name or "",
        merchant_name=t.merchant_name,
        amount=float(t.amount),
        transaction_type=t.transaction_type or ("income" if float(t.amount) > 0 else "debit"),
        category=t.nudge_category,
        subcategory=t.subcategory,
        bank_name=t.account_id,
        source_statement_id=t.statement_id,
        raw_description=t.raw_description,
        confidence_score=float(t.confidence_score) if t.confidence_score is not None else None,
        location_city=t.location_city,
        location_state=t.location_state,
        location_country=t.location_country,
        currency=t.currency or "USD",
        is_recurring=t.is_recurring,
        is_anomaly=t.is_anomaly,
        is_ignored=t.is_ignored,
    )


async def _persist_recurring_and_anomalies(db: AsyncSession, user_id, txns: list[Transaction]) -> None:
    await db.execute(delete(RecurringExpense).where(RecurringExpense.user_id == user_id))
    for item in analyzer["detect_recurring"](txns):
        db.add(RecurringExpense(user_id=user_id, **item))
        for txn in txns:
            if analyzer["merchant_key"](txn.merchant_name or txn.raw_description) == analyzer["merchant_key"](item["merchant_name"]):
                txn.is_recurring = True

    existing_result = await db.execute(select(Anomaly.transaction_id, Anomaly.anomaly_type).where(Anomaly.user_id == user_id))
    existing = set(existing_result.all())
    for item in analyzer["detect_soft_anomalies"](txns):
        if (item["transaction_id"], item["anomaly_type"]) in existing:
            continue
        db.add(Anomaly(user_id=user_id, transaction_id=item["transaction_id"], anomaly_score=0.65, merchant_name=item.get("merchant_name"), amount=item.get("amount") or 0, ai_context=item["explanation"], explanation=item["explanation"], anomaly_type=item["anomaly_type"], severity=item["severity"], user_status="pending"))
        for txn in txns:
            if txn.id == item["transaction_id"]:
                txn.is_anomaly = True
