# ORCHESTRA AI Release Checklist

## 1. Backend

- [ ] `pnpm install --frozen-lockfile`
- [ ] `pnpm db:generate`
- [ ] `pnpm typecheck`
- [x] `pnpm test`
- [ ] `pnpm build`
- [x] `pnpm lint`

## 2. Frontend

- [ ] `pnpm install --frozen-lockfile`
- [x] `pnpm build`
- [ ] Open the deployed/local dashboard and verify no console errors.

## 3. Database / runtime

- [ ] PostgreSQL reachable
- [ ] Redis reachable
- [ ] Prisma migrations applied
- [ ] `/live` returns 200
- [ ] `/ready` returns 200 when dependencies are healthy
- [ ] `/health` reports healthy dependencies
- [ ] `/openapi.json` returns OpenAPI JSON
- [ ] `/docs` loads Swagger UI
- [ ] `/metrics` returns Prometheus text

## 4. Demo Mode

- [ ] Local submission uses `DEMO_MODE=true`
- [x] No external provider key is required for demo mode
- [ ] Demo request persists telemetry
- [ ] Dashboard/history show persisted demo activity

## 5. Production safety

- [ ] Production uses `DEMO_MODE=false`
- [ ] Provider credentials come from the deployment secret store
- [ ] JWT secrets are replaced with strong deployment secrets
- [ ] `API_KEY_SALT` is replaced with a strong deployment secret
- [ ] `CORS_ORIGINS` is restricted to trusted frontend origins
- [ ] No `.env` or private-key material is committed
- [x] Customer API-key rollout remains explicitly deferred

## 6. Container

- [ ] Docker build succeeds
- [ ] Container starts as non-root `orchestra` user
- [ ] Container healthcheck passes
- [ ] `/live` is reachable inside the container
- [ ] Production database migration is run separately with `migrate-production.sh`

## Release decision

Only mark the release **CERTIFIED** after all environment-dependent boxes above pass in CI or the target deployment environment.

## Verification note (2026-12-30, local branch `pepper/complete-orchestra`)

Verified locally with Node 24 / pnpm 10.34.10 (`npx --yes pnpm@10 ...`):

- Backend `pnpm test` — **pass** (5 files, 18 tests; workspace packages now
  resolve from source in Vitest, so no pre-built `dist/` is needed).
- Backend `pnpm lint` — **pass** (0 errors; backend now has its own ESLint
  config and generated Data Connect code is excluded).
- Frontend `pnpm lint` — **pass** (0 errors, 13 `react-refresh` warnings in
  UI primitives); frontend `tsc --noEmit` — **pass**; frontend `pnpm build`
  — **pass**.
- Demo-mode code path (deterministic demo adapter, no provider key) verified
  by code inspection and the test suite; a live demo run was **not** possible
  in this environment (no PostgreSQL/Redis/Docker), so runtime/demo boxes
  above remain unchecked.

Still blocked / not verified in this environment:

- `pnpm db:generate` fails downloading Prisma engines (`ECONNRESET` from the
  Prisma CDN; a mirror attempt timed out). Because the Prisma client is not
  generated, backend `pnpm typecheck` and `pnpm build` fail with only the two
  missing-export errors (`PrismaClient`, `Prisma`) — everything else
  typechecks. Re-run `pnpm db:generate && pnpm typecheck && pnpm build` where
  the Prisma CDN is reachable (CI does this).
- PostgreSQL/Redis/Docker are unavailable here, so database/runtime, live
  demo persistence, dashboard console, and container boxes remain unchecked.
  The production Dockerfile was fixed statically (workspace `node_modules`
  are now copied into the image) but not built.
- `.env` files are no longer tracked on this branch and are git-ignored, but
  they exist in earlier published history: the production-safety box stays
  unchecked until any real secrets in them are rotated.
- `pnpm install --frozen-lockfile` was not re-run in this pass (dependencies
  were pre-installed); CI runs it on every push/PR.

## Phase 2 verification note (2026-12-30, except real provider adapters)

Done locally on `pepper/complete-orchestra`: stub providers report
not-connected/unhealthy, are excluded from production `/v1/models`, and
throw `PROVIDER_NOT_CONNECTED` outside demo mode; per-provider circuit
breaker + fallback to demo/connected providers; labelled Prometheus
metrics; security headers; cost breakdown by provider/model (API + UI);
frontend lint 0 errors/0 warnings, tsc + build pass; backend lint pass,
35 tests pass (9 files, incl. app contract tests); staging compose, manual
deploy workflow skeleton, Dependabot, PR/issue templates, smoke/load
scripts, deployment/observability docs; unused generated Data Connect
code removed. CI now includes dependency audit + Trivy image scan steps
(not yet run — needs push/PR).

Still blocked/external: `pnpm db:generate` ECONNRESET (Prisma CDN) so
backend typecheck/build fail only on missing generated Prisma exports;
`pnpm audit` also ECONNRESET locally; no Docker/Postgres/Redis here for
live runtime verification; secret rotation, push/PR/CI, hosting/DB/Redis
provisioning, platform secrets, domain/HTTPS, backups/alerts, and license
choice are owner actions. Real stub-provider adapters intentionally not
built in this pass.
