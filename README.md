# ORCHESTRA AI — Enterprise LLM Gateway

ORCHESTRA AI is a full-stack AI middleware platform: a Fastify/TypeScript
gateway that sits between client applications and LLM providers, plus a
React dashboard for operating it. Clients talk to one OpenAI-compatible API;
the gateway handles authentication, validation, prompt-security checks, cost
estimation and budget enforcement, provider routing, retries/fallback,
telemetry persistence, and Prometheus metrics.

> **Honest status:** the gateway pipeline, demo provider, and OpenAI adapter
> are real, working code. Adapters for Claude, Gemini, DeepSeek, Groq, Ollama,
> Azure OpenAI, and OpenRouter are registered stubs that throw a typed not-connected error outside demo mode — they are **not** connected to those providers yet. See
> [Provider status](#provider-status) and [Limitations](#limitations--deferred-work).

## Architecture

```
┌────────────────────┐      ┌──────────────────────────────────────────────┐
│  React dashboard   │      │              Fastify gateway                 │
│  (TanStack Start)  │─────▶│                                              │
│  src/              │ HTTP │  Helmet · CORS · rate limit · request IDs    │
└────────────────────┘      │  JWT / API-key auth · RBAC · Zod validation  │
                            │                                              │
┌────────────────────┐      │  Pipeline: validation → security → cost →    │
│  API clients / SDK │─────▶│  routing → provider → response →             │
│  POST /v1/chat/... │      │  observability (telemetry)                   │
└────────────────────┘      │                                              │
                            │  Retry/fallback engine · SSE streaming       │
                            └───────┬──────────────────┬───────────────────┘
                                    │                  │
                          ┌─────────▼────────┐  ┌──────▼───────┐   ┌──────────────┐
                          │   PostgreSQL     │  │    Redis     │   │  Providers   │
                          │   (Prisma, 19    │  │  rate limit, │   │  OpenAI (real)│
                          │    models)       │  │  BullMQ queue│   │  Demo (real)  │
                          └──────────────────┘  └──────────────┘   │  others (stub)│
                                                                     └──────────────┘
```

## Features (verified in code)

- **OpenAI-compatible API** — `POST /v1/chat/completions` (including SSE
  streaming with `stream: true`) and `GET /v1/models`.
- **Deterministic Demo Mode** — `DEMO_MODE=true` runs the full pipeline with a
  built-in demo provider (`orchestra-demo-model`, `orchestra-fast-demo`,
  `orchestra-reasoning-demo`, and `orchestra-demo-failure` for recovery
  testing). No provider API key is required; telemetry is still persisted.
- **Real OpenAI adapter** — chat completions + streaming against
  `api.openai.com`, with timeout handling, sanitized provider errors, usage
  mapping, and a health check against the real models endpoint.
- **Request pipeline** — validation, prompt-injection/size security checks
  (blocked requests persist a security event), cost estimation, per-project
  budget enforcement, pass-through provider/model routing, provider execution,
  response shaping, and observability.
- **Cost & budgets** — token/cost accounting per request, project budget
  limits (`GET/PATCH /api/v1/projects/:projectId/budget`), spend tracking.
- **Retry / fallback** — retry engine with fallback execution and persisted
  recovery events (`GET /api/v1/recovery`).
- **Auth & multi-tenancy** — registration/login/refresh/logout, sessions,
  Argon2 password hashing, JWT access/refresh tokens, organizations, members
  and invitations, projects, RBAC, audit logs, notifications, and project API
  keys (generate/rotate/revoke, hash-only storage).
- **Telemetry & observability** — persisted request events (no prompt/response
  content or credentials stored), metrics/history/observability/security APIs,
  and a Prometheus text endpoint at `GET /metrics` (process/request counters).
- **Operations** — `/live`, `/ready`, `/health`, `/status`, Swagger UI at
  `/docs`, machine-readable OpenAPI at `/openapi.json`, structured Pino
  logging with redaction, Helmet/CORS/compression/rate limiting.
- **Dashboard** — React 19 + TanStack Start UI with pages for gateway try-it,
  providers, router, cost, history, observability, security, self-healing,
  projects, API keys, notifications, profile, and settings.

## Provider status

| Provider | Status | Notes |
|---|---|---|
| Demo | ✅ Real | Deterministic local provider for demos/evaluation; streaming supported. |
| OpenAI | ✅ Real | Real API calls (generate + SSE stream + health); requires `OPENAI_API_KEY`. |
| Claude (Anthropic) | 🟡 Stub | Registered adapter returning marked stub responses; `ANTHROPIC_API_KEY` is parsed in config but not yet used by the adapter. |
| Gemini | 🟡 Stub | Marked stub responses; health reports `false` (not-connected). |
| DeepSeek | 🟡 Stub | Marked stub responses. |
| Groq | 🟡 Stub | Marked stub responses. |
| Ollama | 🟡 Stub | Marked stub responses (no local Ollama call yet). |
| Azure OpenAI | 🟡 Stub | Marked stub responses. |
| OpenRouter | 🟡 Stub | Extra registered adapter beyond the original seven; stub responses. |

Routing is currently **pass-through**: the requested provider/model is used
(demo models always resolve to the demo provider). Cost/latency-aware smart
routing, load balancing, and failover chains are future work — see
`backend/apps/gateway/src/core/pipeline/stages/routing.stage.ts`.

## Architecture

```mermaid
flowchart LR
  UI[React/TanStack dashboard<br/>Vercel] -->|HTTPS, JWT| API[Fastify gateway]
  Client[OpenAI-compatible clients] -->|/v1/chat/completions| API
  API --> Pipe[Pipeline: validation → security → cost/budget → routing → provider → observability]
  Pipe --> CB[Circuit breaker + fallback]
  CB --> OpenAI[OpenAI adapter ✅ real]
  CB --> Demo[Demo adapter ✅ demo mode]
  CB -.-> Stubs[Claude/Gemini/DeepSeek/Groq/Ollama/Azure/OpenRouter<br/>🟡 stubs, not-connected]
  API --> PG[(PostgreSQL / Prisma)]
  API --> Redis[(Redis)]
  API --> Metrics[/metrics Prometheus/]
```

## Tech stack

- **Frontend:** React 19, TanStack Start/Router, Vite, Tailwind CSS 4,
  Radix UI, Recharts, Framer Motion, TypeScript.
- **Backend:** Node.js 22+, Fastify 5, TypeScript (strict), Prisma 6,
  PostgreSQL 16, Redis 7 (ioredis), BullMQ, Socket.IO, Zod, Pino,
  Argon2, JSON Web Tokens, Vitest, ESLint 9, Prettier.
- **Tooling:** pnpm workspaces (separate frontend and backend workspaces),
  Docker / Docker Compose, GitHub Actions.

## Repository layout

```
.
├── src/                    # Frontend (TanStack Start): routes, components, lib
├── backend/
│   ├── apps/gateway/       # Fastify API server (entry point: src/server.ts)
│   ├── packages/           # config, database, redis, logger, queue, auth,
│   │                       # errors, validation, middleware, shared, events
│   ├── prisma/             # schema.prisma (19 models), migrations, seed.ts
│   ├── docker/             # Dockerfile, Dockerfile.dev, compose files
│   └── docs/               # architecture + milestone/deployment notes
├── docs/                   # RELEASE-CHECKLIST.md, milestone notes, SDK notes
├── sdk/                    # JavaScript + Python SDK skeletons
├── cli/                    # CLI entry point
├── examples/quickstart/    # JS + Python quickstart examples
├── functions/              # Firebase Functions (separate workspace)
├── DEMO_MODE_SUBMISSION.md # Demo evaluation guide
└── .github/workflows/      # frontend-ci.yml, backend-ci.yml
```

## Quickstart (demo mode)

Prerequisites: Node.js 22+, pnpm 9+ (via Corepack: `corepack enable`), and
Docker for PostgreSQL/Redis (or your own local instances).

### 1. Backend

```bash
cd backend
cp .env.example .env        # then edit .env — never commit it
# For the demo, set at least:
#   DEMO_MODE=true
#   DATABASE_URL pointing at the compose Postgres (host port 55433)
pnpm install --frozen-lockfile
pnpm docker:up              # Postgres on localhost:55433, Redis on 6379
pnpm db:generate            # generate the Prisma client
pnpm db:migrate             # apply migrations
pnpm db:seed                # seed demo org/project/provider (prints DEMO_PROJECT_ID)
pnpm dev                    # gateway on http://localhost:3001
```

### 2. Frontend

```bash
# from the repository root, in a second terminal
cp .env.example .env        # VITE_API_URL=http://localhost:3001, VITE_DEMO_MODE=true
pnpm install --frozen-lockfile
pnpm dev                    # Vite dev server (URL printed in the terminal)
```

### 3. Try it

```bash
# Model discovery
curl http://localhost:3001/v1/models

# Demo chat completion (no provider key needed in demo mode)
curl -X POST http://localhost:3001/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"orchestra-demo-model","messages":[{"role":"user","content":"Explain how ORCHESTRA AI works"}]}'

# Streaming (SSE chunks, ending with data: [DONE])
curl -N -X POST http://localhost:3001/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"orchestra-demo-model","messages":[{"role":"user","content":"Explain machine learning"}],"stream":true}'

# Health / metrics / docs
curl http://localhost:3001/live
curl http://localhost:3001/health
curl http://localhost:3001/metrics
# Swagger UI: http://localhost:3001/docs
```

Then open the dashboard, confirm the **DEMO MODE** indicator, send a request
from the Gateway page, and check Dashboard metrics and Request History.

To use the real OpenAI adapter instead, set `DEMO_MODE=false` and
`OPENAI_API_KEY` in `backend/.env`, and request a real model (for example
`gpt-4o-mini`) with a valid project context.

## Environment variables

Names and purpose only — put real values in your local `.env` files or your
deployment secret store, never in git. `.env` files are git-ignored;
`.env.example` files contain placeholders only.

### Frontend (`.env`)

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Gateway base URL the dashboard calls (e.g. `http://localhost:3001`). |
| `VITE_DEMO_MODE` | Shows demo-mode UI/fallback behaviour in the dashboard. |

### Backend (`backend/.env`)

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` / `test` / `production` (production enables safety checks). |
| `PORT`, `HOST` | Gateway listen address (default port `3001`). |
| `LOG_LEVEL` | Pino log level. |
| `DATABASE_URL` | PostgreSQL connection string for Prisma. |
| `REDIS_URL` | Redis connection string (rate limiting, queues). |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Token signing secrets (min. 32 chars; placeholders rejected in production). |
| `JWT_EXPIRY`, `JWT_REFRESH_EXPIRY` | Access/refresh token lifetimes. |
| `API_KEY_SALT` | Salt for hashing project API keys (min. 16 chars). |
| `OPENAI_API_KEY` | Enables the real OpenAI adapter. |
| `ANTHROPIC_API_KEY` | Reserved for the Claude adapter (currently a stub). |
| `DEVELOPMENT_PROJECT_ID` | Optional fixed project for development gateway calls. |
| `DEMO_MODE` | Enables the deterministic demo provider (must be `false` in production). |
| `DEMO_PROJECT_ID` | Optional demo project ID printed by `pnpm db:seed`. |
| `CORS_ORIGINS` | Comma-separated trusted frontend origins (no wildcard/localhost in production). |
| `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS` | Gateway rate-limit budget/window. |
| `MAX_BODY_SIZE` | Maximum request body size in bytes. |
| `QUEUE_PREFIX` | BullMQ queue name prefix. |

## API endpoints

OpenAI-compatible (no dashboard session required; demo/dev identity rules apply):

| Method | Path | Description |
|---|---|---|
| `POST` | `/v1/chat/completions` | Chat completion; `stream: true` for SSE. |
| `GET` | `/v1/models` | List models available in this environment. |

System:

| Method | Path | Description |
|---|---|---|
| `GET` | `/live` | Liveness probe. |
| `GET` | `/ready` | Readiness probe (503 if DB/Redis down). |
| `GET` | `/health` | DB/Redis health detail. |
| `GET` | `/status` | Process/version status. |
| `GET` | `/metrics` | Prometheus text metrics. |
| `GET` | `/openapi.json` | OpenAPI document. |
| `GET` | `/docs` | Swagger UI. |

Authenticated API (`/api/v1`, JWT bearer token unless noted):

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET/PATCH /auth/me`, `GET/DELETE /auth/sessions`, `DELETE /auth/sessions/:sessionId` |
| Organizations | `POST/GET /organizations`, `GET/PATCH/DELETE /organizations/:orgId`, members + invite under `/organizations/:orgId/members` |
| Projects | `POST/GET /organizations/:orgId/projects`, `GET/PATCH/DELETE .../projects/:projectId`, `POST .../archive`, `POST .../duplicate` |
| API keys | `POST/GET /projects/:projectId/api-keys`, `GET/DELETE .../:apiKeyId`, `POST .../:apiKeyId/rotate`, `POST .../:apiKeyId/revoke` |
| Providers | `GET /providers`, `GET /providers/:providerId`, `POST/PATCH /providers` (admin), `GET /providers/:providerId/models` |
| Gateway | `POST /gateway/` (execute through the pipeline), `GET /gateway/provider-health` |
| Telemetry | `GET /metrics`, `GET /history`, `GET /observability`, `GET /security`, `GET /recovery` (project-scoped), `GET/PATCH /projects/:projectId/budget` |
| Demo | `GET /demo/status`, `GET /demo/metrics`, `GET /demo/history` |
| Audit / notifications | `GET /organizations/:orgId/audit-logs`; `GET /notifications`, `PATCH /notifications/:notificationId/read`, `PATCH /notifications/read-all`, `GET /notifications/unread-count` |

## Testing, lint, and builds

Frontend (repository root):

```bash
pnpm install --frozen-lockfile
pnpm lint          # ESLint (0 errors; react-refresh warnings in UI primitives)
pnpm exec tsc --noEmit
pnpm build
```

Backend (`backend/`):

```bash
pnpm install --frozen-lockfile
pnpm db:generate   # required before typecheck/build (Prisma client)
pnpm lint
pnpm typecheck
pnpm test          # Vitest; workspace packages resolve from source, no pre-build needed
pnpm build         # pnpm -r build across workspace packages + gateway
```

CI runs these on GitHub Actions: `.github/workflows/frontend-ci.yml` (lint +
build) and `.github/workflows/backend-ci.yml` (lint, typecheck, tests with
Postgres/Redis services, build, Docker build).

## Deployment notes

- **Production gateway image:** `backend/docker/Dockerfile` (multi-stage,
  non-root `orchestra` user, `/live` healthcheck). Build from `backend/`:
  `docker build -f docker/Dockerfile -t orchestra-ai-gateway .`
- **Production compose:** `backend/docker/docker-compose.production.yml`
  expects external PostgreSQL/Redis and secrets via environment variables;
  run migrations separately (`backend/docker/migrate-production.sh`).
- **Local services:** `backend/docker/docker-compose.yml` provides Postgres
  (host port `55433`), Redis (`6379`), a dev gateway, and pgAdmin for local
  development only — its bundled credentials are dev defaults, not secrets.
- **Production safety:** config validation rejects placeholder JWT/API-key
  secrets, `DEMO_MODE=true`, and wildcard/localhost CORS origins when
  `NODE_ENV=production`. Provider credentials must come from the deployment
  secret store.
- **Frontend:** build with `pnpm build` at the root and set `VITE_API_URL` to
  the deployed gateway URL. See `backend/docs/PRODUCTION-DEPLOYMENT.md` and
  `docs/RELEASE-CHECKLIST.md` before calling a release certified.

## Limitations / deferred work

- Claude, Gemini, DeepSeek, Groq, Ollama, Azure OpenAI, and OpenRouter
  adapters are stubs (marked `stub: true` in responses); only OpenAI and the
  demo provider make real calls. Stub health checks always report healthy.
- Routing is pass-through (requested provider/model); smart cost/latency
  routing, load balancing, A/B testing, and automatic failover chains are not
  implemented yet. Retry/fallback exists in the gateway service, but there is
  no circuit-breaker implementation.
- Customer-facing paid API access, subscriptions, and Stripe billing are
  intentionally deferred; project API-key management exists, but a customer
  billing/issuance rollout does not.
- The gateway requires PostgreSQL and Redis at startup (it connects to both
  before listening), including in demo mode.
- `prisma generate` needs network access to Prisma's engine CDN (or a mirror)
  on first setup; typecheck/build depend on the generated client.
- Firebase Data Connect schema lives in `dataconnect/`; generated client code was removed (unused, no imports) and can be regenerated if Data Connect is adopted.

## Security note

Never commit `.env` files or real credentials. If a real secret was ever
committed to this repository's history, rotate it — removing the file from
the current tree does not purge it from history.
