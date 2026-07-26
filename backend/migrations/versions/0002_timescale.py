"""Optionally enable TimescaleDB and convert transactions to a hypertable.

Revision ID: 0002_timescale
Revises: 0001_initial
Create Date: 2026-06-18

TimescaleDB is used when the server makes the extension available. On managed
Postgres services that do not provide it (including Supabase Postgres 17), this
migration is intentionally a no-op. The application works on ordinary
PostgreSQL; it only loses hypertable chunking at very large transaction scale.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002_timescale"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _timescaledb_available() -> bool:
    """Return whether this Postgres server offers the TimescaleDB extension."""
    bind = op.get_bind()
    return bool(
        bind.execute(
            sa.text(
                "SELECT EXISTS ("
                "SELECT 1 FROM pg_available_extensions "
                "WHERE name = 'timescaledb'"
                ")"
            )
        ).scalar()
    )


def _timescaledb_installed() -> bool:
    """Return whether TimescaleDB is installed in the current database."""
    bind = op.get_bind()
    return bool(
        bind.execute(
            sa.text(
                "SELECT EXISTS ("
                "SELECT 1 FROM pg_extension "
                "WHERE extname = 'timescaledb'"
                ")"
            )
        ).scalar()
    )


def upgrade() -> None:
    if not _timescaledb_available():
        return

    op.execute("CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;")

    # Timescale requires every unique constraint to include the partition key.
    op.execute(
        "ALTER TABLE transactions "
        "DROP CONSTRAINT IF EXISTS transactions_plaid_transaction_id_key;"
    )
    op.execute(
        "ALTER TABLE transactions ADD CONSTRAINT uq_transactions_plaid_id_date "
        "UNIQUE (plaid_transaction_id, date);"
    )

    # The single-column primary key and dependent FK are incompatible with the
    # hypertable partition key. Keep an explicit lookup index for anomalies.
    op.execute(
        "ALTER TABLE anomalies "
        "DROP CONSTRAINT IF EXISTS anomalies_transaction_id_fkey;"
    )
    op.execute(
        "ALTER TABLE transactions "
        "DROP CONSTRAINT IF EXISTS transactions_pkey;"
    )
    op.execute(
        "ALTER TABLE transactions "
        "ADD CONSTRAINT transactions_pkey PRIMARY KEY (id, date);"
    )
    op.create_index(
        "ix_anomalies_transaction_id",
        "anomalies",
        ["transaction_id"],
        if_not_exists=True,
    )

    op.execute(
        "SELECT create_hypertable("
        "'transactions', 'date', "
        "chunk_time_interval => INTERVAL '1 month', "
        "if_not_exists => TRUE, migrate_data => TRUE"
        ");"
    )


def downgrade() -> None:
    # Plain-Postgres installs did no work during upgrade, so they have nothing
    # to reverse. Hypertables cannot be converted back without rebuilding.
    if not _timescaledb_installed():
        return

    op.drop_index(
        "ix_anomalies_transaction_id",
        table_name="anomalies",
        if_exists=True,
    )
    op.execute(
        "ALTER TABLE transactions "
        "DROP CONSTRAINT IF EXISTS transactions_pkey;"
    )
    op.execute(
        "ALTER TABLE transactions "
        "ADD CONSTRAINT transactions_pkey PRIMARY KEY (id);"
    )
    op.execute(
        "ALTER TABLE anomalies "
        "ADD CONSTRAINT anomalies_transaction_id_fkey "
        "FOREIGN KEY (transaction_id) REFERENCES transactions(id);"
    )
    op.execute(
        "ALTER TABLE transactions "
        "DROP CONSTRAINT IF EXISTS uq_transactions_plaid_id_date;"
    )
    op.execute(
        "ALTER TABLE transactions "
        "ADD CONSTRAINT transactions_plaid_transaction_id_key "
        "UNIQUE (plaid_transaction_id);"
    )