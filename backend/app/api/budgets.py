from datetime import date

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import CurrentUser, get_current_user
from app.db.session import get_db
from app.models.budget import Budget
from app.models.budget_category import BudgetCategory
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.budget import BudgetAdjustRequest, BudgetGenerateRequest, BudgetOut, BudgetRegenerateRequest, BudgetSaveRequest
from app.services.budget_engine import diff_allocations
from app.services.affordability_service import resolve_monthly_income
from app.services.category_profile_service import build_category_profiles
from app.services.category_role_service import roles_for_categories
from app.services.claude_service import claude_service
from app.services.income_service import detect_income
from app.services.scenario_simulation_service import simulate_category_change

router = APIRouter(prefix="/budgets", tags=["budgets"])


def _month_start(d: date) -> date:
    return d.replace(day=1)


async def _previous_month_allocations(db: AsyncSession, user_id, month: date) -> dict | None:
    prev_month = month - relativedelta(months=1)
    result = await db.execute(
        select(Budget).where(Budget.user_id == user_id, Budget.month == prev_month)
    )
    prev = result.scalar_one_or_none()
    return prev.allocations if prev else None


async def _category_baselines(db: AsyncSession, user_id, months: int = 3) -> dict[str, float]:
    """
    Was: total spend / months per category -- a flat average, skewed by
    any single expensive month. That's the exact weakness
    category_profile_service (median + recency-weighted average +
    volatility-aware buffer) was built to fix in the statement-upload
    flow -- this flow just wasn't calling it yet. Now both flows read
    their category baselines from the same function instead of two
    different formulas for the same kind of data.
    """
    cutoff = date.today() - relativedelta(months=months)
    result = await db.execute(
        select(Transaction).where(
            Transaction.user_id == user_id,
            Transaction.date >= cutoff,
            Transaction.amount < 0,
        )
    )
    txns = result.scalars().all()
    profiles = build_category_profiles(txns)
    return {cat: profile.suggested_amount for cat, profile in profiles.items()}


async def _month_spend_by_category(db: AsyncSession, user_id, month: date) -> dict[str, float]:
    next_month = month + relativedelta(months=1)
    result = await db.execute(
        select(Transaction).where(
            Transaction.user_id == user_id,
            Transaction.date >= month,
            Transaction.date < next_month,
            Transaction.amount < 0,
        )
    )
    txns = result.scalars().all()

    totals: dict[str, float] = {}
    for t in txns:
        cat = t.nudge_category or "Other"
        totals[cat] = totals.get(cat, 0) + abs(float(t.amount))
    return {cat: round(total, 2) for cat, total in totals.items()}


async def _category_roles_for(db: AsyncSession, user_id, spending_history: dict[str, float]) -> dict[str, str]:
    """
    Was: a hardcoded set of 4 literal category names ({"Rent",
    "Utilities", "Utilities & Bills", "Health"}) -- it ignored whatever
    the user actually configured in Budget Categories entirely, and
    couldn't recognize a category outside that exact list no matter how
    the user set it up. Then: returned only the non-negotiable subset as
    a list, which was enough for v1's fixed-vs-everything-else binary
    but not enough for compute_budget_allocation_v2's full role-priority
    waterfall (fixed_essential > variable_essential > savings_or_debt >
    discretionary) -- that needs every category's role, not just which
    ones are non-negotiable.

    Reads the user's real BudgetCategory rows (an explicit
    category_type="fixed" always wins) and falls back to name-based
    defaults (Rent, Utilities, Insurance, etc.) for categories the user
    hasn't explicitly configured yet.
    """
    result = await db.execute(select(BudgetCategory).where(BudgetCategory.user_id == user_id))
    category_types = {c.name: c.category_type for c in result.scalars().all()}
    return roles_for_categories(list(spending_history.keys()), category_types)


def _normalize_allocations(raw: dict) -> dict:
    allocations = {}
    for category, alloc in (raw or {}).items():
        name = str(category).strip()
        if not name:
            continue
        allocations[name] = {
            "allocated": max(float(alloc.get("allocated", 0) or 0), 0),
            "spent": max(float(alloc.get("spent", 0) or 0), 0),
            "is_non_neg": bool(alloc.get("is_non_neg", False)),
        }
    return allocations


async def _with_current_spend(db: AsyncSession, budget: Budget) -> Budget:
    allocations = _normalize_allocations(budget.allocations)
    spending = await _month_spend_by_category(db, budget.user_id, budget.month)
    for category, spent in spending.items():
        allocations.setdefault(category, {"allocated": 0, "spent": 0, "is_non_neg": False})
        allocations[category]["spent"] = spent
    budget.allocations = allocations
    budget.total_allocated = sum(v["allocated"] for v in allocations.values())
    return budget


async def _income_estimate_for(db: AsyncSession, user_id, user: User | None) -> tuple[float | None, str]:
    """
    Was: generate_budget() hard-required user.monthly_income to already
    be manually set, raising a 400 otherwise -- even though
    income_service could derive an estimate from linked transaction
    history, exactly like decision_context.py's safe-to-spend and the
    scenarios endpoint already do. Manual entry still always wins when
    present; this only fills the gap when nothing was ever typed in.
    """
    user_income = float(user.monthly_income) if user and user.monthly_income is not None else None
    if user_income is not None:
        return user_income, "manual"
    txns = (await db.execute(select(Transaction).where(Transaction.user_id == user_id))).scalars().all()
    return resolve_monthly_income(None, detect_income(txns))


@router.post("/generate", response_model=BudgetOut)
async def generate_budget(
    payload: BudgetGenerateRequest,
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_result = await db.execute(select(User).where(User.id == current.id))
    user = user_result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=400, detail="Complete onboarding before generating a budget")

    monthly_income, income_source = await _income_estimate_for(db, current.id, user)
    if monthly_income is None:
        raise HTTPException(
            status_code=400,
            detail="Not enough transaction history to estimate your income yet -- "
                   "set it manually in Settings, or connect a bank account / upload a statement.",
        )

    month = _month_start(payload.month or date.today())

    existing_result = await db.execute(
        select(Budget).where(Budget.user_id == current.id, Budget.month == month)
    )
    existing = existing_result.scalar_one_or_none()
    if existing and not payload.regenerate:
        await _with_current_spend(db, existing)
        return await _to_budget_out(db, existing)

    spending_history = await _category_baselines(db, current.id)
    category_roles = await _category_roles_for(db, current.id, spending_history)
    previous_allocations = await _previous_month_allocations(db, current.id, month)

    ai_result = claude_service.generate_budget(
        monthly_income=monthly_income,
        spend_ceiling=float(user.spend_ceiling) if user.spend_ceiling else None,
        buffer_pct=float(user.buffer_pct),
        spending_by_category=spending_history,
        category_roles=category_roles,
        previous_allocations=previous_allocations,
    )

    total_allocated = sum(v["allocated"] for v in ai_result["allocations"].values())

    if existing:
        existing.allocations = ai_result["allocations"]
        existing.buffer_reserved = ai_result["buffer_reserved"]
        existing.total_allocated = total_allocated
        existing.ai_reasoning = ai_result["reasoning"]
        existing.engine_version = ai_result["engine_version"]
        existing.prompt_version = ai_result["prompt_version"]
        existing.constrained_tiers = ai_result["constrained_tiers"]
        existing.validation_warnings = ai_result["validation_warnings"]
        existing.income_estimate = monthly_income
        budget = existing
    else:
        budget = Budget(
            user_id=current.id,
            month=month,
            allocations=ai_result["allocations"],
            buffer_reserved=ai_result["buffer_reserved"],
            total_allocated=total_allocated,
            generated_by_ai=True,
            income_estimate=monthly_income,
            ai_reasoning=ai_result["reasoning"],
            engine_version=ai_result["engine_version"],
            prompt_version=ai_result["prompt_version"],
            constrained_tiers=ai_result["constrained_tiers"],
            validation_warnings=ai_result["validation_warnings"],
        )
        db.add(budget)

    await db.commit()
    await db.refresh(budget)
    await _with_current_spend(db, budget)
    return await _to_budget_out(db, budget)


@router.get("/current", response_model=BudgetOut)
async def get_current_budget(
    current: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    month = _month_start(date.today())
    result = await db.execute(select(Budget).where(Budget.user_id == current.id, Budget.month == month))
    budget = result.scalar_one_or_none()
    if budget is None:
        raise HTTPException(status_code=404, detail="No budget generated yet for this month")
    await _with_current_spend(db, budget)
    return await _to_budget_out(db, budget)


@router.put("/current", response_model=BudgetOut)
async def save_current_budget(
    payload: BudgetSaveRequest,
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    month = _month_start(payload.month or date.today())
    user_result = await db.execute(select(User).where(User.id == current.id))
    user = user_result.scalar_one_or_none()
    if user is None:
        user = User(id=current.id, email=current.email or f"{current.id}@local.test")
        db.add(user)

    if payload.monthly_income is not None:
        user.monthly_income = payload.monthly_income
    if payload.total_budget is not None:
        user.spend_ceiling = payload.total_budget
    if user.monthly_income is not None and user.spend_ceiling is not None:
        user.onboarding_complete = True

    result = await db.execute(select(Budget).where(Budget.user_id == current.id, Budget.month == month))
    budget = result.scalar_one_or_none()

    spending = await _month_spend_by_category(db, current.id, month)
    allocations = {}
    for category in payload.categories:
        name = category.name.strip()
        if not name:
            continue
        allocations[name] = {
            "allocated": max(float(category.allocated or 0), 0),
            "spent": spending.get(name, max(float(category.spent or 0), 0)),
            "is_non_neg": category.is_non_neg,
        }

    for name, spent in spending.items():
        allocations.setdefault(name, {"allocated": 0, "spent": spent, "is_non_neg": False})

    total_allocated = sum(v["allocated"] for v in allocations.values())
    buffer_reserved = max(float(user.monthly_income or 0) - float(user.spend_ceiling or total_allocated), 0)

    if budget:
        budget.allocations = allocations
        budget.buffer_reserved = buffer_reserved
        budget.total_allocated = total_allocated
        budget.generated_by_ai = False
        budget.ai_reasoning = payload.ai_reasoning
    else:
        budget = Budget(
            user_id=current.id,
            month=month,
            allocations=allocations,
            buffer_reserved=buffer_reserved,
            total_allocated=total_allocated,
            generated_by_ai=False,
            ai_reasoning=payload.ai_reasoning,
        )
        db.add(budget)

    await db.commit()
    await db.refresh(budget)
    await _with_current_spend(db, budget)
    return await _to_budget_out(db, budget)


@router.post("/adjust", response_model=BudgetOut)
async def adjust_budget(
    payload: BudgetAdjustRequest,
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    month = _month_start(date.today())
    result = await db.execute(select(Budget).where(Budget.user_id == current.id, Budget.month == month))
    budget = result.scalar_one_or_none()
    if budget is None:
        raise HTTPException(status_code=404, detail="No budget found for this month")

    allocations = _normalize_allocations(budget.allocations)
    if payload.category not in allocations:
        allocations[payload.category] = {"allocated": 0, "spent": 0, "is_non_neg": False}

    allocations[payload.category]["allocated"] = payload.new_allocated
    budget.allocations = allocations
    budget.total_allocated = sum(v["allocated"] for v in allocations.values())
    budget.generated_by_ai = False  # user override

    await db.commit()
    await db.refresh(budget)
    await _with_current_spend(db, budget)
    return await _to_budget_out(db, budget)


@router.post("/regenerate", response_model=BudgetOut)
async def regenerate_budget(
    payload: BudgetRegenerateRequest,
    current: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Was: the only way to change one category after generation was
    /adjust, which just overwrites that one number and recomputes the
    total -- every other category keeps its old amount even though the
    edited one now claims a different share of the budget, and the new
    total is never checked against actual spendable income at all.

    This reflows every other category around the change instead, using
    the same role-priority engine (compute_budget_allocation_v2) that
    generation already uses -- reuses simulate_category_change from the
    scenario simulation service (same "what if this category changes"
    logic, just persisted here instead of only previewed).
    """
    month = _month_start(date.today())
    result = await db.execute(select(Budget).where(Budget.user_id == current.id, Budget.month == month))
    budget = result.scalar_one_or_none()
    if budget is None:
        raise HTTPException(status_code=404, detail="No budget found for this month")

    user_result = await db.execute(select(User).where(User.id == current.id))
    user = user_result.scalar_one_or_none()
    income_estimate, _ = await _income_estimate_for(db, current.id, user)
    if income_estimate is None:
        raise HTTPException(status_code=400, detail="Could not determine income to regenerate against")

    spending_by_category = await _category_baselines(db, current.id)
    category_roles = await _category_roles_for(db, current.id, spending_by_category)

    scenario = simulate_category_change(income_estimate, spending_by_category, category_roles, payload.category, payload.new_amount)

    new_allocations = {
        cat: {"allocated": alloc["allocated"], "spent": 0, "is_non_neg": alloc["is_non_neg"]}
        for cat, alloc in scenario.after_allocations.items()
    }
    # Categories with no transaction history (e.g. a custom category
    # just added) never make it into _category_baselines, so they
    # wouldn't appear in scenario.after_allocations either -- without
    # this, they'd silently vanish from the budget instead of just
    # staying at $0.
    for cat, alloc in _normalize_allocations(budget.allocations).items():
        new_allocations.setdefault(cat, {"allocated": 0, "spent": 0, "is_non_neg": alloc.get("is_non_neg", False)})
    budget.allocations = new_allocations
    budget.total_allocated = sum(v["allocated"] for v in new_allocations.values())
    budget.ai_reasoning = scenario.summary
    budget.generated_by_ai = True
    budget.engine_version = "budget-engine-v2"

    await db.commit()
    await db.refresh(budget)
    await _with_current_spend(db, budget)
    return await _to_budget_out(db, budget)


async def _to_budget_out(db: AsyncSession, budget: Budget) -> BudgetOut:
    user_result = await db.execute(select(User).where(User.id == budget.user_id))
    user = user_result.scalar_one_or_none()
    previous_allocations = await _previous_month_allocations(db, budget.user_id, budget.month)
    # Was: monthly_income read only from the live user.monthly_income --
    # None for any budget generated from an estimated income (there was
    # no other way to see that figure once generated, since
    # income_estimate was never even persisted). Now prefers the live
    # manual value when set, falls back to what was actually used when
    # this budget was generated.
    if user and user.monthly_income is not None:
        monthly_income, income_source = float(user.monthly_income), "manual"
    elif budget.income_estimate is not None:
        monthly_income, income_source = float(budget.income_estimate), "estimated"
    else:
        monthly_income, income_source = None, "unavailable"
    return BudgetOut(
        id=budget.id,
        month=budget.month,
        monthly_income=monthly_income,
        income_source=income_source,
        total_budget=float(user.spend_ceiling) if user and user.spend_ceiling is not None else None,
        allocations=budget.allocations,
        buffer_reserved=float(budget.buffer_reserved),
        total_allocated=float(budget.total_allocated),
        generated_by_ai=budget.generated_by_ai,
        ai_reasoning=budget.ai_reasoning,
        engine_version=budget.engine_version,
        prompt_version=budget.prompt_version,
        constrained_tiers=budget.constrained_tiers or [],
        validation_warnings=budget.validation_warnings or [],
        changes_from_previous=diff_allocations(previous_allocations, budget.allocations),
    )
