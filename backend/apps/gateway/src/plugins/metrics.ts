// Lightweight Prometheus metrics registry (no extra dependency).
// Labelled HTTP counters + latency histogram, provider outcome counters,
// plus process gauges. Process-local by design; scrape per instance.

const BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

function esc(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}
function labels(pairs: Record<string, string>): string {
  const parts = Object.entries(pairs).map(([k, v]) => `${k}="${esc(v)}"`);
  return parts.length ? `{${parts.join(',')}}` : '';
}

export class MetricsRegistry {
  private httpTotal = new Map<string, number>();
  private httpErrors = 0;
  private active = 0;
  private durationBuckets = new Map<string, number[]>();
  private durationSum = new Map<string, number>();
  private durationCount = new Map<string, number>();
  private providerTotal = new Map<string, number>();
  private providerDurationSum = new Map<string, number>();
  private providerDurationCount = new Map<string, number>();
  private startedAt = Date.now();

  httpStarted(): void {
    this.active += 1;
  }

  httpCompleted(method: string, route: string, statusCode: number, durationMs: number): void {
    this.active = Math.max(0, this.active - 1);
    const key = `${method}\0${route}\0${statusCode}`;
    this.httpTotal.set(key, (this.httpTotal.get(key) ?? 0) + 1);
    if (statusCode >= 500) this.httpErrors += 1;
    const hKey = `${method}\0${route}`;
    const buckets = this.durationBuckets.get(hKey) ?? BUCKETS_MS.map(() => 0);
    BUCKETS_MS.forEach((bound, i) => {
      if (durationMs <= bound) buckets[i] = (buckets[i] ?? 0) + 1;
    });
    this.durationBuckets.set(hKey, buckets);
    this.durationSum.set(hKey, (this.durationSum.get(hKey) ?? 0) + durationMs);
    this.durationCount.set(hKey, (this.durationCount.get(hKey) ?? 0) + 1);
  }

  providerCompleted(provider: string, outcome: 'success' | 'error', durationMs: number): void {
    const key = `${provider}\0${outcome}`;
    this.providerTotal.set(key, (this.providerTotal.get(key) ?? 0) + 1);
    this.providerDurationSum.set(
      provider,
      (this.providerDurationSum.get(provider) ?? 0) + durationMs,
    );
    this.providerDurationCount.set(provider, (this.providerDurationCount.get(provider) ?? 0) + 1);
  }

  render(): string {
    const lines: string[] = [];
    const total = Array.from(this.httpTotal.values()).reduce((a, b) => a + b, 0);
    lines.push(
      '# HELP orchestra_http_requests_total Total HTTP requests by method, route and status.',
      '# TYPE orchestra_http_requests_total counter',
      `orchestra_http_requests_total ${total}`,
    );
    for (const [key, value] of this.httpTotal) {
      const [method, route, status] = key.split('\0');
      lines.push(
        `orchestra_http_requests_by_route_total${labels({ method: method!, route: route!, status: status! })} ${value}`,
      );
    }
    lines.push(
      '# HELP orchestra_http_errors_total Total HTTP 5xx responses.',
      '# TYPE orchestra_http_errors_total counter',
      `orchestra_http_errors_total ${this.httpErrors}`,
      '# HELP orchestra_http_requests_active Current in-flight HTTP requests.',
      '# TYPE orchestra_http_requests_active gauge',
      `orchestra_http_requests_active ${this.active}`,
      '# HELP orchestra_http_request_duration_ms HTTP request duration histogram (ms).',
      '# TYPE orchestra_http_request_duration_ms histogram',
    );
    for (const [key, buckets] of this.durationBuckets) {
      const [method, route] = key.split('\0');
      BUCKETS_MS.forEach((bound, i) => {
        lines.push(
          `orchestra_http_request_duration_ms_bucket${labels({ method: method!, route: route!, le: String(bound) })} ${buckets[i] ?? 0}`,
        );
      });
      const count = this.durationCount.get(key) ?? 0;
      lines.push(
        `orchestra_http_request_duration_ms_bucket${labels({ method: method!, route: route!, le: '+Inf' })} ${count}`,
        `orchestra_http_request_duration_ms_sum${labels({ method: method!, route: route! })} ${(this.durationSum.get(key) ?? 0).toFixed(3)}`,
        `orchestra_http_request_duration_ms_count${labels({ method: method!, route: route! })} ${count}`,
      );
    }
    lines.push(
      '# HELP orchestra_provider_requests_total Provider requests by provider and outcome.',
      '# TYPE orchestra_provider_requests_total counter',
    );
    for (const [key, value] of this.providerTotal) {
      const [provider, outcome] = key.split('\0');
      lines.push(
        `orchestra_provider_requests_total${labels({ provider: provider!, outcome: outcome! })} ${value}`,
      );
    }
    lines.push(
      '# HELP orchestra_provider_request_duration_ms_average Average provider latency (ms).',
      '# TYPE orchestra_provider_request_duration_ms_average gauge',
    );
    for (const [provider, count] of this.providerDurationCount) {
      const avg = count ? (this.providerDurationSum.get(provider) ?? 0) / count : 0;
      lines.push(
        `orchestra_provider_request_duration_ms_average${labels({ provider })} ${avg.toFixed(3)}`,
      );
    }
    lines.push(
      '# HELP orchestra_process_uptime_seconds Gateway process uptime in seconds.',
      '# TYPE orchestra_process_uptime_seconds gauge',
      `orchestra_process_uptime_seconds ${((Date.now() - this.startedAt) / 1000).toFixed(3)}`,
      '# HELP orchestra_process_memory_bytes Resident process memory in bytes.',
      '# TYPE orchestra_process_memory_bytes gauge',
      `orchestra_process_memory_bytes ${process.memoryUsage().rss}`,
      '',
    );
    return lines.join('\n');
  }
}

/** Shared registry: HTTP hooks in app.ts and ProviderStage record here. */
export const gatewayMetrics = new MetricsRegistry();
