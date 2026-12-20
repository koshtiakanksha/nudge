# Deploying Nudge (Render + Supabase + Vercel)

This is the launch topology: one backend web service on **Render**, the
database and auth on **Supabase**, the frontend on **Vercel**. No Celery
worker and no Redis — the two periodic jobs run as Render Cron Jobs.

## Why no Celery/Redis

Nothing is enqueued on the request path (statement upload and
categorization run inline in the web process). Celery only ever ran three
scheduled jobs, one of which (Plaid sync) is for bank linking, which is
cut for launch. The remaining two — the nightly anomaly scan and the
weekly pulse email — are plain scheduled commands, so Render Cron runs
them directly without a broker.

If a later feature (e.g. Phase 4 email forwarding) adds real request-path
background work that needs retries and idempotency, reintroduce a queue
then — a Postgres-backed queue, still no Redis required.

## Backend on Render

`render.yaml` at the repo root is a Render Blueprint. It defines:

- `nudge-backend` — the FastAPI web service (Docker, `backend/Dockerfile`).
  Runs `alembic upgrade head` before each deploy, then uvicorn.
- `nudge-anomaly-scan` — cron, 4am UTC, `python -m app.jobs.anomaly_scan`.
- `nudge-weekly-pulse` — cron, Mon 8am UTC, `python -m app.jobs.weekly_pulse`.

Create the services from the Blueprint, then set the secret env vars
(everything marked `sync: false`) in the Render dashboard:

| Var | Value |
| --- | --- |
| `SECRET_KEY` | a random 64-char string |
| `TOKEN_ENCRYPTION_KEY` | Fernet key (`python backend/scripts/gen_key.py`) |
| `ALLOWED_ORIGINS` | your Vercel URL, e.g. `https://nudge.vercel.app` (no localhost) |
| `DATABASE_URL` | Supabase pooled connection, `postgresql+asyncpg://...` |
| `SYNC_DATABASE_URL` | same DB, `postgresql://...` (Alembic uses this) |
| `SUPABASE_URL` | `https://<project>.supabase.co` |
| `SUPABASE_JWT_SECRET` | Supabase JWT secret (verifies tokens) |
| `SUPABASE_SERVICE_ROLE_KEY` | needed so account deletion removes the auth user |
| `ANTHROPIC_API_KEY` | optional; AI falls back to mock without it |
| `SENDGRID_API_KEY` | optional; weekly email is a no-op until set |
| `SENTRY_DSN` | optional |

The production startup check (`validate_production`) refuses to boot if
`SUPABASE_URL` or `TOKEN_ENCRYPTION_KEY` is missing, `SECRET_KEY` is the
dev default, `DEBUG` is true, or `ALLOWED_ORIGINS` contains localhost.

## Database on Supabase

Use the Supabase Postgres you already have. Get the connection string
from **Project Settings > Database**:

- `DATABASE_URL`: prefix the pooled connection with `postgresql+asyncpg://`.
- `SYNC_DATABASE_URL`: the same host/db with a plain `postgresql://` prefix.

Migrations run automatically via the backend's `preDeployCommand`.

## Frontend on Vercel

Set these at build time (they are inlined into the client bundle):

- `NEXT_PUBLIC_API_URL` — the Render backend URL + `/api/v1`.
- `NEXT_PUBLIC_SUPABASE_URL` — your Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — the Supabase publishable (anon) key.

## Forecasting note

Prophet's `cmdstan` backend is **not** built by default (it adds minutes
to every image build). Launch ships the moving-average baseline and
forecasting falls back gracefully. To enable Prophet, build with
`--build-arg INSTALL_CMDSTAN=1`.
