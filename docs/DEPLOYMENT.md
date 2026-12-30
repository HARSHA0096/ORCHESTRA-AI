# Deployment guide (staging → production)

Nothing here provisions or pays for hosting. Owner (Manognya/Harsha) must
approve hosting, domain, and secret rotation first.

## Environments
| | Staging/demo | Production |
|---|---|---|
| Frontend | Vercel preview/staging, `VITE_DEMO_MODE=true` allowed | Vercel production, `VITE_DEMO_MODE=false` |
| Backend | `backend/docker/docker-compose.staging.yml`, demo or OpenAI-only | `backend/docker/docker-compose.production.yml`, `DEMO_MODE=false` |
| DB/Redis | Managed Postgres 16+ / Redis 7+ (separate from prod) | Managed, backups on |
| Providers | Demo and/or OpenAI | OpenAI only until stub adapters are real |

## Env var names (values only in platform secret store)
Frontend: `VITE_API_URL`, `VITE_DEMO_MODE`.
Backend: `NODE_ENV`, `PORT`, `HOST`, `LOG_LEVEL`, `DATABASE_URL`, `REDIS_URL`,
`JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_EXPIRY`, `JWT_REFRESH_EXPIRY`,
`API_KEY_SALT`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` (reserved, stub),
`CORS_ORIGINS` (exact frontend origin), `RATE_LIMIT_MAX`,
`RATE_LIMIT_WINDOW_MS`, `MAX_BODY_SIZE`, `QUEUE_PREFIX`, `DEMO_MODE`,
`DEMO_PROJECT_ID`, `DEVELOPMENT_PROJECT_ID`, `TRUST_PROXY` (true only behind
a trusted proxy), `SENTRY_DSN` (optional, see OBSERVABILITY.md).

## Sequence
1. Rotate any secrets that were in the previously public `.env` files.
2. Push branch, open PR, CI green, merge (no force-push; Lovable-connected).
3. Provision managed Postgres/Redis; set secrets in platform store.
4. Build image: `cd backend && docker build -f docker/Dockerfile -t orchestra-ai-gateway:<sha> .`
5. Migrate separately: `npx prisma migrate deploy --schema=prisma/schema.prisma`
   (never `migrate dev` in production). Seed only for demo/staging.
6. Start gateway; wait for `/ready` = 200; point frontend `VITE_API_URL` at
   the HTTPS backend domain; redeploy frontend.
7. Smoke test: `BASE_URL=https://<api-domain> node scripts/smoke-test.mjs`
   (add `SMOKE_CHAT=1` on demo/staging only).
8. Monitor logs/metrics; keep previous image for rollback. Migrations must
   stay backward-compatible with the rollback version.

## Verification on a machine with Docker/Postgres/Redis
```bash
cd backend
cp .env.example .env   # set DEMO_MODE=true + local DATABASE_URL for demo
pnpm install --frozen-lockfile
pnpm docker:up
pnpm db:generate && pnpm db:migrate && pnpm db:seed
pnpm typecheck && pnpm test && pnpm build && pnpm lint
pnpm dev
docker build -f docker/Dockerfile -t orchestra-ai-gateway:test .
```
