# ServiceHub: Service Booking & Order Management System

A full-stack app where customers browse services, book time slots and manage their bookings, and administrators
manage the service catalogue and move bookings through their lifecycle.

| | |
|---|---|
| **Backend** | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, PostgreSQL 16, Redis (optional cache) |
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, React Hook Form + Zod |
| **Auth** | JWT access + refresh tokens, bcrypt password hashing, role-based access control (CUSTOMER / ADMIN) |
| **Ops** | Docker + Docker Compose, GitHub Actions CI (lint, tests, build), Pytest against real PostgreSQL |

## Live demo

| | URL |
|---|---|
| **Frontend** | https://fourteenzone.vercel.app |
| **API docs (Swagger)** | https://fourteenzone.onrender.com/docs |
| **Health check** | https://fourteenzone.onrender.com/health |
| **Demo video** | https://drive.google.com/file/d/1oxmCg3Eb1C15sHwRJ9PMCJdoszWEolhB/view?usp=sharing |

Log in with the [demo credentials](#demo-credentials) below.

> The backend runs on Render's free tier, which sleeps after 15 minutes without traffic. **The first request may
> take up to a minute** while it wakes up. If the app says it can't reach the server, open the health check link
> once, wait for `{"status":"ok"}`, then reload.

---

## Contents

1. [Quick start (Docker)](#quick-start-docker)
2. [Demo credentials](#demo-credentials)
3. [Running without Docker](#running-without-docker)
4. [Tests](#tests)
5. [Features](#features)
6. [Architecture](#architecture)
7. [Key technical decisions](#key-technical-decisions)
8. [Project structure](#project-structure)
9. [Deployment](#deployment)
10. [Screenshots](#screenshots)
11. [Known limitations and next steps](#known-limitations-and-next-steps)

More detail: [Database design & ER diagram](docs/database.md) · [API reference](docs/api.md)

---

## Quick start (Docker)

Requirements: Docker Desktop (or Docker Engine + Compose v2).

```bash
cp .env.example .env        # optional; every variable has a default
docker compose up --build
```

| URL | What |
|---|---|
| http://localhost:3000 | Frontend |
| http://localhost:8000/docs | Swagger UI (API docs) |
| http://localhost:8000/redoc | ReDoc |
| http://localhost:8000/health | Health check |

On startup the backend container runs `alembic upgrade head`, then `python -m app.seed` (creates the admin account
and, with `SEED_DEMO_DATA=true`, a demo customer and 10 sample services).

## Demo credentials

| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` | `Admin12345` |
| Customer | `customer@example.com` | `Customer123` |

You can also register new customer accounts from the UI. Registration never creates admins; admins come from the
`FIRST_ADMIN_EMAIL` / `FIRST_ADMIN_PASSWORD` settings.

## Running without Docker

**Backend** (needs PostgreSQL; Redis is optional):

```bash
cd backend
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env                                 # point DATABASE_URL at your Postgres
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload                        # http://localhost:8000/docs
```

**Frontend**:

```bash
cd frontend
npm install
cp .env.example .env.local                           # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev                                          # http://localhost:3000
```

## Tests

The backend suite (70 tests) runs against a **real PostgreSQL** database, because the double-booking guarantee
relies on a Postgres exclusion constraint and row locks that SQLite can't emulate. The schema is created by running
the actual Alembic migrations, so the migrations are tested too. The test database is created automatically if missing.

```bash
cd backend
# quickest way to get a throwaway Postgres:
docker run -d --name sbs-test-pg -e POSTGRES_PASSWORD=postgres -p 55432:5432 postgres:16-alpine
TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:55432/service_booking_test pytest
ruff check .
```

What's covered:

- **Auth**: registration and validation, duplicate email, login failures, disabled accounts, expired / forged /
  wrong-type tokens, the refresh flow, and that registration can't escalate to admin.
- **RBAC**: customers get 403 on admin endpoints, admins can't create customer bookings, and customers get 404 on
  other customers' bookings.
- **Services**: CRUD, validation, unique names, inactive visibility, search/filter/sort/pagination, deleting a booked
  service (409), and availability slots.
- **Bookings**: past bookings, bookings outside opening hours, inactive services, overlap conflicts, customer
  double-booking, rebooking a cancelled slot, cancellation rules and cut-off window, the full lifecycle with audit
  history, admin filters and stats.
- **Concurrency**: 5 threads race for the same slot and exactly one wins (`test_concurrent_requests_for_same_slot_only_one_wins`).
- **State machine**: the full 5×5 transition matrix as pure unit tests.

Frontend: `npm run lint` and `npm run build` (type-checked) run in CI.

## Features

**Customers**: register/login · browse services with search, category and price filters, sorting and pagination ·
service details · pick a date and see live slot availability · book with contact phone, address and notes · booking
history with status filter · booking details with status timeline · cancel eligible bookings.

**Admins**: dashboard (counts by status, upcoming, completed revenue, pending queue) · create/edit/activate/
deactivate/delete services, pricing and opening hours · all bookings with status, date range and customer search
filters · booking details with history · status updates limited to valid transitions · user list.

**Booking rules**

```
PENDING ──► CONFIRMED ──► IN_PROGRESS ──► COMPLETED
   │            │
   └────────────┴──► CANCELLED
```

- COMPLETED and CANCELLED are terminal. There is intentionally no reopen transition; the defined administrative
  process is to create a new booking.
- Customers can cancel only PENDING/CONFIRMED bookings, and only up to `CANCELLATION_CUTOFF_HOURS` (default 2 h) before start.
- A booking must start at least `MIN_BOOKING_LEAD_MINUTES` (60) ahead and at most `MAX_BOOKING_DAYS_AHEAD` (90).
- It must fit entirely inside the service's opening hours (in `BUSINESS_TIMEZONE`).
- No two active bookings of a service may overlap, and a customer can't hold two overlapping bookings.
- The price is snapshotted onto the booking.

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>Next.js SPA] -- "JSON + Bearer JWT" --> API
    subgraph Backend [FastAPI]
      API[Routers<br/>app/api/routes] --> D[Dependencies<br/>auth · RBAC · DB session]
      API --> S[Services<br/>business logic]
      S --> R[booking_rules<br/>pure state machine]
      S --> M[SQLAlchemy models]
      S --> C[(Redis cache)]
      API -. background task .-> N[Notifications]
    end
    M --> P[(PostgreSQL)]
```

The backend is layered so that each layer has one job:

| Layer | Location | Responsibility |
|---|---|---|
| Routers | `app/api/routes/` | HTTP only: parse input, call a service, choose the status code. No business logic. |
| Dependencies | `app/api/deps.py` | DB session per request, `CurrentUser`, `AdminUser`, `CustomerUser` (RBAC as reusable `Annotated` types) |
| Schemas | `app/schemas/` | Pydantic request/response models: validation and serialisation. |
| Services | `app/services/` | Use cases and transactions (`booking_service`, `service_catalog`, `auth_service`…). Raise domain exceptions. |
| Rules | `app/services/booking_rules.py` | Pure functions: the transition table and the cancellation policy. No I/O, so trivially unit-tested. |
| Models | `app/models/` | Tables, relationships and DB constraints. |
| Core | `app/core/` | Settings (env vars), security (bcrypt/JWT), logging, exceptions + handlers. |

The frontend is a client-rendered app on the Next.js App Router. `src/lib/api.ts` is a typed API client that
attaches the token, refreshes it transparently on `TOKEN_EXPIRED` and turns error responses into `ApiError`.
`AuthProvider` holds the session. `RequireAuth` guards routes by role. Pages are composed from small reusable UI
components (`src/components/ui`).

## Key technical decisions

### Authentication & authorisation
- **bcrypt** password hashing (cost 12, configurable). Passwords over 72 bytes are rejected rather than silently
  truncated. Login does a dummy hash check for unknown emails so response timing doesn't reveal which emails exist.
- **Short-lived access token (30 min) + refresh token (7 days)**, both HS256 JWTs with a `type` claim so one can't be
  used as the other. `exp`, `iat`, `sub` and `type` are required claims. Expired tokens return a distinct
  `TOKEN_EXPIRED` code, which the frontend uses to refresh and retry once, with a single shared in-flight refresh.
- **The role is loaded from the database on every request**, not trusted from the token, so disabling or demoting a
  user takes effect immediately.
- **RBAC** is declared per endpoint with dependency types (`AdminUser`, `CustomerUser`, `CurrentUser`), which makes
  the access level visible in the function signature.
- **Preventing unauthorised booking changes:** customers can only read or cancel bookings where
  `customer_id == current_user.id`. Otherwise they get **404** (not 403) so ids can't be enumerated. Status changes
  exist only on `/admin/...` endpoints guarded by `AdminUser`. Registration ignores any `role` field. The frontend
  route guards are only for UX; every rule is enforced on the server.
- In production the app refuses to start with the default or a short `JWT_SECRET_KEY`.

### Concurrent booking requests
Double booking is prevented at two layers:

1. **Pessimistic row locks.** `create_booking` runs `SELECT … FOR UPDATE` on the customer row and then the service
   row (always in that order, so no deadlocks). Concurrent requests for the same service queue up, and the
   second one sees the first one's booking in its overlap check and gets a clean `409 SLOT_UNAVAILABLE`.
2. **Database exclusion constraint.** `EXCLUDE USING gist (service_id WITH =, tstzrange(start_time, end_time) WITH &&)
   WHERE status <> 'CANCELLED'` makes overlapping active bookings impossible at the storage level, even for a future
   code path that forgets the lock. Its violation is also mapped to `409`.

Status updates lock the booking row (`FOR UPDATE`) so two admins can't apply conflicting transitions at the same
time; the second one gets a `409` based on the fresh state. A test fires 5 simultaneous requests for one slot and
asserts exactly one `201`.

### Error handling
A small exception hierarchy (`NotFoundError`, `ConflictError`, `BusinessRuleError`,
`InvalidStatusTransitionError`, …) is raised from the service layer. Centralised handlers in `app/core/exceptions.py`
map those, plus Pydantic validation errors, HTTP errors, unexpected `IntegrityError`s and unhandled exceptions, to
**one JSON error shape** with a stable machine-readable `code`. 500s never leak internals; they're logged with a
traceback and the request id. The frontend uses `code` for specific UX (e.g. on `SLOT_UNAVAILABLE` it clears the
selection and refreshes availability; on `EMAIL_TAKEN` it marks the email field).

### Data access & performance
- List endpoints eager-load relationships (`joinedload` for many-to-one, `selectinload` for history) to avoid N+1
  queries. Detail and list views run a fixed number of queries regardless of page size.
- Counting and paging are done in SQL. Sorting uses a whitelist of columns (enums), never raw user input.
- Composite indexes match the hot queries: `(service_id, start_time)` and `(customer_id, start_time)`.
- The admin dashboard uses aggregate queries (`COUNT … GROUP BY`, `SUM`) instead of loading rows.

### Redis caching (bonus)
The public service listing is cached in Redis (`app/services/cache.py`) for 60 s, keyed by a hash of the query
parameters. Invalidation uses a **namespace version**: any service create/update/delete increments
`services:version`, which makes every old key unreachable in O(1), without `SCAN`/`DEL`. Admin views
(`include_inactive`) bypass the cache. If Redis is down or not configured, the cache degrades to a miss and logs a
warning; it can never fail a request.

### Background notifications (bonus)
Booking creation, cancellation and every status change schedule a notification through FastAPI `BackgroundTasks`, so
the response isn't delayed. `app/services/notifications.py` currently logs the message; swapping in email/SMS
or a durable queue (Celery/RQ/arq) only touches that module.

### Logging & configuration
Structured log lines carry a per-request id (`X-Request-ID`, generated if absent and echoed in the response).
Every request is logged with method, path, status and duration, along with key domain events (booking created,
status changed, failed login). All configuration comes from environment variables via `pydantic-settings`
(`app/core/config.py`). `.env.example` files document them.

### Frontend
- **Client-rendered app on the App Router.** The API is the single source of truth and tokens live in the browser, so
  pages fetch data client-side. Following Next 16's Cache Components rules, components that read dynamic route
  params or the URL are wrapped in `<Suspense>`.
- **Every data view handles loading, error (with retry) and empty states.** These are reusable components:
  `PageLoader`, `ErrorState`, `EmptyState`.
- Forms use **React Hook Form + Zod** with rules mirroring the backend (password strength, phone format, price
  decimals, opening < closing). Server-side field errors are mapped back onto fields.
- Reusable UI kit: `Button`, `Field/Input/Select/Textarea` (accessible labels and error descriptions), `Modal`
  (native `<dialog>`), `StatusBadge`, `Pagination`, `Card`, `PageHeader`.
- The layout is responsive (mobile nav, tables scroll horizontally, grids collapse).

## Project structure

```
.
├── backend/
│   ├── app/
│   │   ├── api/            # routers + dependencies (auth, RBAC, db session)
│   │   ├── core/           # config, security, logging, exceptions
│   │   ├── db/             # declarative base, engine/session
│   │   ├── models/         # SQLAlchemy models
│   │   ├── schemas/        # Pydantic schemas
│   │   ├── services/       # business logic, booking rules, cache, notifications
│   │   ├── main.py         # app factory, middleware, handlers
│   │   └── seed.py         # admin + demo data
│   ├── alembic/            # migrations
│   ├── tests/              # pytest suite
│   └── Dockerfile
├── frontend/
│   ├── src/app/            # routes (pages)
│   ├── src/components/     # UI kit + feature components
│   ├── src/lib/            # API client, types, hooks, formatting
│   └── Dockerfile
├── docs/                   # database.md (ER diagram), api.md
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Deployment

The live demo runs on free tiers:

```mermaid
flowchart LR
    U[Browser] --> V[Vercel<br/>Next.js frontend<br/>fourteenzone.vercel.app]
    U -- "API calls (CORS)" --> R[Render<br/>FastAPI Docker container<br/>fourteenzone.onrender.com]
    R --> N[(Neon<br/>serverless PostgreSQL)]
    R -.-> C[(Redis<br/>optional cache)]
```

| Part | Platform | Why |
|---|---|---|
| Database | **Neon** (PostgreSQL) | Free tier doesn't expire (Render's free Postgres is deleted after 30 days); supports the `btree_gist` extension the booking constraint needs |
| Backend | **Render** web service, built from `backend/Dockerfile` | Same image as local Docker; runs migrations + seed on start |
| Frontend | **Vercel** | Native Next.js hosting |

**Database (Neon)**
1. Create a project in the same region as the backend.
2. Copy the **direct** connection string (connection pooling off), which is used as `DATABASE_URL`.
   No manual setup is needed: the backend runs the migrations on startup.

**Backend (Render)**
1. New **Web Service** from the repo, language **Docker**, root directory `backend`, health check path `/health`.
2. Environment variables:

   | Variable | Value |
   |---|---|
   | `ENVIRONMENT` | `production` (refuses to start without a strong `JWT_SECRET_KEY`) |
   | `DATABASE_URL` | Neon connection string (`postgresql://…?sslmode=require` works as-is) |
   | `JWT_SECRET_KEY` | random, ≥ 32 chars: `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
   | `CORS_ORIGINS` | `https://fourteenzone.vercel.app` (exact origin, no trailing slash) |
   | `REDIS_URL` | optional (e.g. Upstash `rediss://…`); leave empty to disable caching |
   | `BUSINESS_TIMEZONE` | e.g. `Asia/Kathmandu` |
   | `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PASSWORD`, `SEED_DEMO_DATA` | admin account and demo data |
   | `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` | `5` / `5` to stay within the free database's connection limit |

3. On start the container runs `alembic upgrade head`, then the seed script, then listens on Render's `$PORT`.

**Frontend (Vercel)**
1. Import the repo, root directory `frontend`.
2. Set `NEXT_PUBLIC_API_URL=https://fourteenzone.onrender.com`. It's inlined at build time, so redeploy after
   changing it.

Secrets live only in the platforms' environment settings; nothing secret is committed to the repository.

## Screenshots

_Add screenshots to `docs/screenshots/` and link them here: services list, booking form with slots, my bookings,
admin dashboard, admin bookings with status update, admin services._

## Known limitations and next steps

- **Token storage:** tokens are kept in `localStorage` for simplicity. That's readable by injected scripts if an
  XSS bug ever existed. The hardening step is an httpOnly, `SameSite` refresh-token cookie plus an in-memory access
  token. Refresh tokens are stateless; adding a `jti` denylist (Redis) would enable logout-everywhere and rotation
  with reuse detection.
- **Rate limiting** on `/auth/login` and `/auth/register` (e.g. Redis-backed sliding window) is the next security
  addition.
- **Scaling:** the API is stateless (JWT, no server sessions), so it scales horizontally behind a load balancer.
  Next steps would be PgBouncer for connection pooling, read replicas for list and report endpoints, moving
  notifications to a durable queue with workers, and CDN-hosted frontend assets. Under very heavy contention for one
  service, the row lock serialises bookings for that service only; other services are unaffected.
- **Live updates:** booking status changes could be pushed over WebSockets or SSE (Redis pub/sub fan-out across
  instances) instead of the current refresh-on-action.
- Per-staff capacity (several bookings of one service in parallel) would generalise the "one booking per slot"
  model. It would need a `capacity` column and a count-based check instead of the exclusion constraint.
