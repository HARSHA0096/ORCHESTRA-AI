# Changelog

## Unreleased (local branch `pepper/complete-orchestra`, not yet pushed)
- Stub providers now report not-connected/unhealthy, are excluded from
  production `/v1/models`, and throw a typed error outside demo mode.
- Per-provider circuit breaker + fallback to demo/connected providers.
- Labelled Prometheus metrics (HTTP histogram, provider outcomes).
- Security headers, `TRUST_PROXY`/`SENTRY_DSN` env names, cost breakdown
  by provider/model, app contract tests (35 backend tests).
- Frontend: honest not-connected labelling; react-refresh warnings cleared.
- Deployment readiness: staging compose, manual deploy workflow skeleton,
  Dependabot, PR/issue templates, smoke/load scripts, deployment docs.
- Earlier in this branch: tests/lint/CI fixed, `.env` untracked, README added.

## 2026-11-26
- Last pushed `main` state before the local completion branch.
