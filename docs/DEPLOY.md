# Deploying Nudge (Render free + Supabase + Vercel)

This is the launch topology, all on free tiers: one backend web service on
**Render (free plan)**, the database and auth on **Supabase**, the
frontend on **Vercel**. No Celery worker and no Redis. The periodic jobs
run as **scheduled GitHub Actions**, so the Render footprint is a single
free service.

## Why no Celery/Redis

Nothing is enqueued on the request path (statement upload and
categorization run inline in the web process). Celery only ever ran three
scheduled jobs, one of which (Plaid sync) is for bank linking, which is
cut for launch. The remaining two — the nightly anomaly scan and the
weekly pulse email — are plain scheduled commands, so a scheduler runs
them directly without a broker.

If a later feature (e.g. Phase 4 email forwarding) adds real request-path
background work that needs retries and idempotency, reintroduce a queue
then — a Postgres-backed queue, still no Redis required.

## Backend on Render (free)

`render.yaml` at the repo root is a Render Blueprint. It defines one
service:

- `nudge-backend` — the FastAPI web service, `plan: free`, Docker
  (`backend/Dockerfile`). Because the free plan has no `preDeployCommand`,
  the Dockerfile's `ENTRYPOINT` is a startup script
  (`backend/scripts/start.sh`) that runs `alembic upgrade head` and then
  `exec`s uvicorn on `$PORT`. No `dockerCommand` override is needed.

Create the service from the Blueprint, then set the secret env vars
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
| `SENTRY_DSN` | optional |

The production startup check (`validate_production`) refuses to boot if
`SUPABASE_URL` or `TOKEN_ENCRYPTION_KEY` is missing, `SECRET_KEY` is the
dev default, `DEBUG` is true, or `ALLOWED_ORIGINS` contains localhost.

## Database on Supabase

Use the Supabase Postgres you already have. Get the connection string
from **Project Settings > Database**:

- `DATABASE_URL`: prefix the pooled connection with `postgresql+asyncpg://`.
- `SYNC_DATABASE_URL`: the same host/db with a plain `postgresql://` prefix.

Migrations run automatically on startup (inside the service's
`backend/scripts/start.sh`, the Dockerfile ENTRYPOINT), since the free
plan has no pre-deploy hook.

## Scheduled jobs (GitHub Actions)

Instead of Render cron jobs, the periodic jobs run from
`.github/workflows/scheduled-jobs.yml`:

- **Anomaly scan** — daily at 4am UTC (`python -m app.jobs.anomaly_scan`).
- **Weekly pulse email** — **disabled for now.** The job is commented out
  in the workflow; re-enable it (and add the `SendGrid` schedule) once
  `SENDGRID_API_KEY` is configured.

Add these as repo secrets (**Settings > Secrets and variables >
Actions**), matching the backend's values: `DATABASE_URL`,
`SYNC_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_SECRET`,
`TOKEN_ENCRYPTION_KEY`, `SECRET_KEY`, and optionally `ANTHROPIC_API_KEY`.
You can also run the job on demand from the Actions tab
(`workflow_dispatch`).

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
