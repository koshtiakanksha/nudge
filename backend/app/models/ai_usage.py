import uuid
from datetime import date as date_type
from datetime import datetime

from sqlalchemy import Date, DateTime, Numeric, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class AIUsage(Base):
    """One row per Claude API call.

    Used to enforce the global daily spend cap and per-user daily action
    caps (see app/services/ai_guard.py). `usage_date` is the UTC calendar
    day the call was made, so caps reset at midnight UTC. `user_id` is a
    plain UUID, not a foreign key: usage should survive account deletion
    for cost accounting, and some calls (background jobs) have no user.
    """

    __tablename__ = "ai_usage"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )
    # Logical action, e.g. "chat", "statement_upload", "categorize",
    # "budget", "anomaly_explain". Lets per-action caps be counted.
    action: Mapped[str] = mapped_column(String, index=True)
    model: Mapped[str | None] = mapped_column(String, nullable=True)
    estimated_cost_usd: Mapped[float] = mapped_column(Numeric(10, 6), default=0)
    usage_date: Mapped[date_type] = mapped_column(Date, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow
    )
