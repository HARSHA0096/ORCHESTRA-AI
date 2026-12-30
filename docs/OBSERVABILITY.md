# Observability

## Built in
- `GET /metrics` — Prometheus text: labelled HTTP counters
  (`orchestra_http_requests_by_route_total{method,route,status}`), latency
  histogram (`orchestra_http_request_duration_ms_bucket/sum/count`),
  provider outcomes (`orchestra_provider_requests_total{provider,outcome}`),
  provider average latency, process uptime/memory. Process-local: scrape
  every instance.
- `GET /live` liveness, `GET /ready` readiness (503 if DB/Redis down),
  `GET /health` dependency detail. Load balancer: liveness `/live`,
  traffic readiness `/ready`.
- Persisted telemetry APIs: `/api/v1/metrics` (incl. cost by provider,
  by model, by provider+model), `/history`, `/observability`, `/recovery`.
- Structured Pino logs with request/correlation IDs; auth headers redacted.

## Set up in the platform (owner action, not done in code)
- Scrape `/metrics`; dashboard HTTP rate/errors/latency + provider outcomes.
- Alerts: `/ready` failing, 5xx rate, p95 latency, provider error rate,
  circuit-breaker open (provider errors spike), DB/Redis down, disk/backup fail.
- Log aggregation: ship container stdout to your platform log store.
- Error tracking: `SENTRY_DSN` env name is reserved in config; installing
  and wiring an SDK (and choosing the service/account) is an owner decision.
  Until then, unhandled errors are logged with stack (non-production) /
  sanitised message (production).
- Uptime checks on frontend + `/live`; backup restore test for Postgres.
