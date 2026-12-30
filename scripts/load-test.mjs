#!/usr/bin/env node
// Tiny load check for /live + /v1/models. Staging/demo ONLY.
// Never run against production without explicit owner approval.
// Usage: BASE_URL=http://localhost:3001 REQUESTS=200 CONCURRENCY=10 node scripts/load-test.mjs
const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!/localhost|127\.0\.0\.1|staging/i.test(base) && process.env.ALLOW_NON_STAGING !== "1") {
  console.error("Refusing non-staging target. Set ALLOW_NON_STAGING=1 only with owner approval.");
  process.exit(2);
}
const total = Number(process.env.REQUESTS ?? 200);
const concurrency = Number(process.env.CONCURRENCY ?? 10);
let done = 0,
  errors = 0;
const latencies = [];
async function worker() {
  while (done < total) {
    done += 1;
    const start = performance.now();
    try {
      const res = await fetch(base + (done % 2 ? "/live" : "/v1/models"));
      if (!res.ok) errors += 1;
      await res.text();
    } catch {
      errors += 1;
    }
    latencies.push(performance.now() - start);
  }
}
const started = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
latencies.sort((a, b) => a - b);
const pct = (p) =>
  latencies[Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1)]?.toFixed(
    1,
  );
console.log(
  JSON.stringify(
    {
      requests: total,
      errors,
      seconds: ((performance.now() - started) / 1000).toFixed(2),
      p50ms: pct(50),
      p95ms: pct(95),
      p99ms: pct(99),
    },
    null,
    2,
  ),
);
