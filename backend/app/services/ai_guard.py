"""Guardrails around Claude usage: kill switch, spend cap, per-user caps.

Every AI-backed request should ask the guard before calling Claude and
record the call afterwards. The checks are intentionally cheap (two
aggregate queries) and fail safe: if the kill switch is off or a cap is
hit, callers fall back to the deterministic mock path rather than erroring
the whole request.

Cost is *estimated* per call from a coarse per-action figure, not measured
from token usage. Exact accounting isn't the goal here; a hard ceiling that
stops runaway spend is. Tighten the estimates after the beta (Phase 7).
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.ai_usage import AIUsage

# Rough upper-bound cost in USD for one call of each action, based on the
# max_tokens each uses in claude_service plus a typical input. Deliberately
# generous so the global cap trips before real spend runs away.
_ACTION_COST_USD = {
    "chat": 0.02,
    "statement_upload": 0.05,
    "categorize": 0.005,
    "budget": 0.02,
    "anomaly_explain": 0.005,
    "price_verdict": 0.01,
}
_DEFAULT_COST_USD = 0.02


def estimated_cost(action: str) -> float:
    return _ACTION_COST_USD.get(action, _DEFAULT_COST_USD)


@dataclass(frozen=True)
class GuardDecision:
    allowed: bool
    reason: str | None = None


def _today_utc():
    return datetime.now(timezone.utc).date()


class AIGuard:
    async def check(
        self,
        db: AsyncSession,
        action: str,
        user_id: UUID | None = None,
    ) -> GuardDecision:
        """Decide whether an AI call for `action` may proceed today."""
        if not settings.ai_enabled:
            return GuardDecision(False, "AI is disabled (kill switch)")

        today = _today_utc()

        # Global daily spend cap.
        spent = await db.scalar(
            select(func.coalesce(func.sum(AIUsage.estimated_cost_usd), 0)).where(
                AIUsage.usage_date == today
            )
        )
        if float(spent or 0) >= settings.ai_daily_cost_limit_usd:
            return GuardDecision(False, "Global daily AI spend cap reached")

        # Per-user daily action caps.
        if user_id is not None:
            limit = self._user_limit_for(action)
            if limit is not None:
                used = await db.scalar(
                    select(func.count())
                    .select_from(AIUsage)
                    .where(
                        AIUsage.user_id == user_id,
                        AIUsage.action == action,
                        AIUsage.usage_date == today,
                    )
                )
                if int(used or 0) >= limit:
                    return GuardDecision(
                        False, f"Daily {action} limit reached for this user"
                    )

        return GuardDecision(True)

    async def record(
        self,
        db: AsyncSession,
        action: str,
        user_id: UUID | None = None,
    ) -> None:
        """Log one AI call so caps and spend reflect it."""
        db.add(
            AIUsage(
                user_id=user_id,
                action=action,
                model=settings.claude_model,
                estimated_cost_usd=estimated_cost(action),
                usage_date=_today_utc(),
            )
        )
        await db.commit()

    @staticmethod
    def _user_limit_for(action: str) -> int | None:
        if action == "chat":
            return settings.ai_user_daily_chat_limit
        if action == "statement_upload":
            return settings.ai_user_daily_upload_limit
        return None


ai_guard = AIGuard()
