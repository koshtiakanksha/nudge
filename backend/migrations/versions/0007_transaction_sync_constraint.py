"""add transaction sync conflict constraint

Revision ID: 0007_transaction_sync_constraint
Revises: 0006_budget_evidence
"""

from typing import Sequence, Union

from alembic import op


revision: str = "0007_transaction_sync_constraint"
down_revision: Union[str, None] = "0006_budget_evidence"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conname = 'uq_transactions_plaid_id_date'
            ) THEN
                ALTER TABLE transactions
                ADD CONSTRAINT uq_transactions_plaid_id_date
                UNIQUE (plaid_transaction_id, date);
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE transactions
        DROP CONSTRAINT IF EXISTS uq_transactions_plaid_id_date;
        """
    )