# Nudge

**See what you keep each month.**

Nudge is a money tracker for students. Add what comes in, what you spend and
what you invest, and it shows what's in your bank and what's left over. No account,
no bank login, no uploads.

**[Open Nudge](https://nudge-three-eta.vercel.app)** · [Just a quick answer](https://nudge-three-eta.vercel.app/quick)

## The student app

- **This month:** what's in your bank, what came in, went out and was
  invested, what's left over, a bar for each spending limit, and every entry
  by day. Arrows go back to earlier months. "Add whole month" takes one total
  for each category instead. On the 1st, three cards sum up the month before.
- **Add:** spent, in or invest. It picks the category from your past entries,
  or from about 200 US stores it knows. Any past date works, and an entry can
  repeat weekly, every 2 weeks or monthly.
- **Insights:** first, whether your money lasts until your end date, and how
  much less a week would do it. Then a month or a year: what's left over, where
  the money went and how that changed, top places, the days you spend most, and
  investing. Parts with nothing to show stay hidden.
- **Settings:** your bank money, and the income that repeats, and one list of
  categories with their budgets. Below that: repeats, things you're saving up for, a check against
  your real bank balance, and backup. The first time you open Nudge, this page
  is the setup.
- **Quick page (`/quick`):** fill in a few blanks and see whether your
  money lasts. Nothing else to set up.

You can add it to your Home Screen, where it opens full screen and works
with no signal. Settings has the steps for iPhone and Android,
and an Install button in Chrome on Android.

Your numbers stay in your browser (localStorage) and are never sent to a
server. That also means they don't sync between devices and a browser can
clear them, so Settings has Export and Import to keep a backup file.

Browsers also keep data separately for each web address, so a preview or
`localhost` starts empty. Those copies say so and can move their numbers to the
real site (`HOME` in `lib/nudge/move.ts`). `saved-formats.test.ts` holds data as
every version saved it, so an update can't lose any.

### How the numbers work

- **In your bank** is your starting balance plus every entry since setup.
- **Left over** is income minus spending and investments. Money put into
  savings counts as left over.
- **Whole-month totals** are added to a month's entries. They change your bank
  balance too, unless the month is from before setup. For the month you set up
  in, Nudge asks.
- **Waiting to invest:** what you don't invest of your monthly goal carries
  over. It's set aside in the forecast, and new investments pay it off first.
- **Dates before you started** only count when looking back, because your
  starting balance already includes them.
- **Fixed costs** are found automatically (`lib/nudge/fixed.ts`): a category
  that has a repeat, costs about the same around the same day each month, or
  has a name like rent, phone or insurance. Everything else is flexible. The
  forecast expects fixed costs again a month later, and nothing ever suggests
  cutting them: tips start with the flexible category that went up most since
  last month. Settings can override each one.
- **"Will my money last?"** uses your average week over the last four, your
  income and what repeats. Savings, investing and goals to come are taken off
  too. Until there are two weeks of purchases it uses your limits. It's an
  estimate, not a promise.

`lib/nudge/week.ts` still works out a safe amount for each week, but no
screen shows it now.

The maths is plain TypeScript in `frontend/lib/nudge/` and
`frontend/lib/runway.ts`. It works in whole cents and has no AI in it.

Offline, `frontend/public/sw.js` stores the pages and the files they load. It
only runs in production builds, and never stores what you type.

### Run it

Node 20 is all you need. No backend, database or keys.

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

## The signed-in app

The first version of Nudge is still here, behind `/login`. It works from
bank transactions or uploaded statements: it forecasts where your spending
will land by month-end, flags unusual changes, explains what's driving
them, and suggests a budget. It has a FastAPI backend and a Postgres
database.

> **Scope note:** price-tracking and local-deals were part of an earlier,
> broader version of this project. They're cut from the active product —
> code still exists (`app/api/price_watches.py`, `app/api/deals.py`,
> `frontend/app/price-watch/`, `frontend/app/deals/`) but isn't registered
> in the API router or linked in navigation. The product is deliberately
> narrower now: forecasting, anomaly/risk detection, budgeting, and a
> grounded chat interface into all three.

### How mock mode works

On the backend, Plaid, Anthropic Claude and SendGrid are each wrapped in a
service class that checks whether its API key is set. If not, it returns
realistic sample data or skips the call. Add keys to `backend/.env` and
each one goes live separately. `GET /health` shows which are mocked.

Signing in is the exception: the browser talks to Supabase directly, so
the signed-in pages need a Supabase project (the free tier works). With no
Supabase settings on the backend, every request uses one local
development user.

### Run it with Docker

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env   # add your Supabase URL and publishable key

# Generate a real encryption key for Plaid tokens (do this even in mock mode).
# Needs Python's cryptography package.
python3 backend/scripts/gen_key.py
# paste the output into backend/.env as TOKEN_ENCRYPTION_KEY

docker-compose up --build backend
```

This starts Postgres, Redis and the backend, and runs the migrations. In a
second terminal, add sample data (a development user, a mock bank and 90
days of transactions), then start the frontend:

```bash
docker-compose exec backend python scripts/seed_dev_data.py
cd frontend && npm install && npm run dev
```

- App: http://localhost:3000/login
- API docs: http://localhost:8000/docs
- Which services are mocked: http://localhost:8000/health

### Run it without Docker

You need Python 3.12 and a running Postgres.

```bash
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in TOKEN_ENCRYPTION_KEY and the database URLs
alembic upgrade head
python scripts/seed_dev_data.py
uvicorn app.main:app --reload
```

Start the frontend as above. Celery is optional, for background sync,
scans and emails:

```bash
celery -A app.tasks.celery_app worker --loglevel=info
celery -A app.tasks.celery_app beat --loglevel=info
```

### How the budgeting engine works

Budget dollar amounts are never generated by an LLM. An earlier version had
Claude produce the numbers directly; an evaluation harness found that was
only ~57% consistent across repeated identical requests, which isn't
acceptable for a number someone might act on financially. The pipeline now
is:

```
transactions
  → income_service.detect_income()          conservative income estimate,
                                              excludes transfers/refunds/
                                              reimbursements from the total
  → category_profile_service                median / recency-weighted
                                              average / MAD-based volatility
                                              per category, role-aware buffer
  → category_role_service                    fixed_essential / variable_
                                              essential / savings_or_debt /
                                              discretionary, per category
  → budget_engine.compute_budget_allocation_v2   deterministic, funds in
                                              role-priority order, caps to
                                              actual spendable income
  → claude_service.generate_budget()         Claude writes ONLY the prose
                                              explanation of a result it
                                              did not compute and cannot
                                              change
```

Two budget flows share this pipeline: `/budgets/generate` (manual-income
onboarding, `/budget` page — falls back to `income_service`'s estimate if
no income was ever typed in) and `/budget/generate-from-history`
(statement-upload, `/smart-budget` page). `/budgets/regenerate` lets a
user edit one category's amount and reflows every other category around
it using the same engine, rather than just overwriting one number.
`/scenarios/simulate` runs the same engine against a hypothetical (income
change, category change, one-time expense) without persisting anything.

`app/services/budget_engine.py` keeps both a v1 (fixed-vs-everything-else
binary) and v2 (full role-priority waterfall) allocator — v1 is no longer
called by any live endpoint but stays in place since it's directly tested
and some evaluation scenarios still exercise it.

### TimescaleDB and Prophet are optional

- **TimescaleDB:** migration `0002_timescale` turns `transactions` into a
  hypertable if the server offers the extension, and does nothing if it
  doesn't. The app works the same on plain Postgres.
- **Prophet:** its `cmdstan` backend isn't built by default. Without it,
  forecasts use a moving average with confidence bands. To enable it, build
  the backend image with `--build-arg INSTALL_CMDSTAN=1`.

### Connecting real services

Each integration becomes "live" the moment its key is present in `backend/.env`:

| Service | Env vars | Used for |
|---|---|---|
| Plaid | `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` | Bank linking, transaction sync |
| Anthropic | `ANTHROPIC_API_KEY` | Categorization, AI budgets, chat, anomaly context |
| Supabase | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` | Auth, hosted Postgres |
| SendGrid | `SENDGRID_API_KEY` | Weekly pulse emails |

### Known tradeoffs

- **Next.js dependency advisories**: pinned to `14.2.35` (patched for the Dec 2025 advisory). A few additional advisories in the Next.js 14→16 range are only resolved by a major-version upgrade to Next 16, which changes App Router conventions enough that it's left as a deliberate followup rather than bundled here.
- **Plaid webhooks** aren't implemented; transaction sync is pull-based (manual sync button + nightly Celery job) rather than push-based. Fine for an MVP/portfolio context; real-time sync would add a webhook receiver endpoint.
- **Single dev user in mock auth mode**: until `SUPABASE_URL` or `SUPABASE_JWT_SECRET` is set on the backend, every request resolves to one fixed UUID. This is intentional for local development but means there's no real multi-user isolation until Supabase auth is wired up.
- **`budget_actions.py`** (category CRUD, manual rebalance) still only understands a binary fixed/flexible distinction, not the 4-role system (`fixed_essential` / `variable_essential` / `savings_or_debt` / `discretionary`) that budget generation now uses. This may be intentional — a manual rebalance is arguably a deliberate user override that should bypass automatic role logic — but it's worth a product decision, not just a code change.
- **`income_service`'s richer output** (individual recurring income streams, next-expected-deposit dates, unmatched candidate transactions) is fully computed but only ever surfaced as a single stability badge in the UI — there's a "where your income comes from" view sitting unbuilt in already-tested data.

## Project layout

```
nudge/
├── backend/                  FastAPI + Celery (Python 3.12)
│   ├── app/
│   │   ├── api/               Route handlers, one file per resource
│   │   ├── core/               config.py (settings/env), security.py (auth + encryption)
│   │   ├── db/                 SQLAlchemy async engine/session
│   │   ├── models/             SQLAlchemy ORM models
│   │   ├── schemas/             Pydantic request/response schemas
│   │   ├── services/            External integrations (Plaid, Claude)
│   │   ├── ml/                  Prophet forecasting, Isolation Forest anomaly detection, evaluation/ harnesses
│   │   ├── tasks/               Celery app + background jobs (sync, scans, emails)
│   │   └── main.py               App entrypoint
│   ├── migrations/             Alembic migrations (incl. TimescaleDB hypertable setup)
│   ├── scripts/                 Dev helpers: gen_key.py, seed_dev_data.py, run_*_evaluation.py
│   ├── tests/                   Pytest suite
│   ├── requirements.txt
│   ├── Dockerfile / Dockerfile.worker
│   └── .env.example
├── frontend/                  Next.js 14 (App Router) + TypeScript
│   ├── app/                     One folder per route (page.tsx); / and /quick are the student pages
│   ├── components/nudge/        Student app: This month, Add, Insights and Settings
│   ├── components/              Quick page and shared UI for the signed-in app
│   ├── lib/nudge/               Student app maths and saving, with tests
│   ├── lib/                      runway.ts (run-out maths), api.ts (typed fetch client), format.ts
│   ├── store/                    Zustand store
│   ├── types/                    Shared TypeScript types mirroring backend schemas
│   ├── Dockerfile
│   └── .env.example
├── shared/runway-cases.json  Runway test cases run by both the frontend and backend tests
├── docs/                      DEPLOY.md, next-steps.md
├── docker-compose.yml         Orchestrates Postgres/Timescale, Redis, backend, worker, beat, frontend
└── .github/workflows/ci.yml   Backend tests (with Postgres), frontend tests and type check
```

### Tech stack

| Layer | Choice |
|---|---|
| Backend | FastAPI, SQLAlchemy 2.0 (async), Alembic, Celery |
| Database | PostgreSQL + TimescaleDB (optional; makes transactions a hypertable) |
| Queue/cache | Redis |
| Auth | Supabase Auth (JWT verification); falls back to a single dev user locally |
| AI | Anthropic Claude — categorization, budget *explanations* (allocation math is a deterministic engine, see above), chat, anomaly explanations |
| ML | Prophet (spend forecasting), scikit-learn Isolation Forest (anomaly detection) |
| Bank data | Plaid (transactions, accounts) |
| Frontend | Next.js 14 App Router, TypeScript, Tailwind, Recharts, Zustand |

## Deploying

The frontend runs on Vercel. The student app needs nothing else. The
signed-in app also needs the backend (Render) and Supabase; see
[docs/DEPLOY.md](docs/DEPLOY.md).

## Testing

```bash
cd frontend
npm test           # Vitest: the student app's maths and saving
npx tsc --noEmit   # type check
npm run lint
npm run build
```

```bash
cd backend
pip install -r requirements-dev.txt
pytest -q
```

Backend tests that need a database are skipped unless `TEST_DATABASE_URL`
points to a Postgres test database. On every pull request, GitHub runs the
backend tests with Postgres, the frontend tests and the type check.
