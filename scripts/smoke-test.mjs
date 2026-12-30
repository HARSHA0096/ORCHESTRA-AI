#!/usr/bin/env node
// Smoke-test a deployed gateway. No secrets required.
// Usage: BASE_URL=https://api.example.com node scripts/smoke-test.mjs
// Optional: SMOKE_CHAT=1 also sends a demo-model chat request (demo/staging only).
const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const checks = [
  ["/live", (b) => b.status === "alive"],
  ["/ready", (b) => b.status === "healthy"],
  ["/health", (b) => ["healthy", "degraded"].includes(b.status)],
  ["/v1/models", (b) => Array.isArray(b.data)],
];
let failed = 0;
for (const [path, ok] of checks) {
  try {
    const res = await fetch(base + path);
    const body = await res.json().catch(() => ({}));
    const pass = res.ok && ok(body);
    console.log(`${pass ? "PASS" : "FAIL"} ${path} (${res.status})`);
    if (!pass) failed += 1;
    if (path === "/v1/models" && Array.isArray(body.data)) {
      console.log(
        "  models:",
        body.data.map((m) => `${m.id} (${m.owned_by})`).join(", ") || "none",
      );
    }
  } catch (error) {
    console.log(`FAIL ${path}: ${error.message}`);
    failed += 1;
  }
}
try {
  const res = await fetch(base + "/metrics");
  const text = await res.text();
  const pass = res.ok && text.includes("orchestra_http_requests_total");
  console.log(`${pass ? "PASS" : "FAIL"} /metrics (${res.status})`);
  if (!pass) failed += 1;
} catch (error) {
  console.log(`FAIL /metrics: ${error.message}`);
  failed += 1;
}
if (process.env.SMOKE_CHAT === "1") {
  const res = await fetch(base + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "orchestra-demo-model",
      messages: [{ role: "user", content: "Smoke test" }],
    }),
  });
  console.log(`${res.ok ? "PASS" : "FAIL"} demo chat (${res.status})`);
  if (!res.ok) failed += 1;
}
process.exit(failed ? 1 : 0);
