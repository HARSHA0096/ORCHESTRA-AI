import { describe, expect, it, vi } from 'vitest';

vi.mock('@orchestra/database', () => ({ prisma: {} }));
import Fastify from 'fastify';
import { MetricsRegistry } from './metrics.js';
import { registerSecurityHeaders } from './security-headers.js';
import { shapeCostBreakdown } from '../domains/telemetry/telemetry.repository.js';

describe('MetricsRegistry', () => {
  it('renders labelled counters, histogram and provider metrics', () => {
    const registry = new MetricsRegistry();
    registry.httpStarted();
    registry.httpCompleted('GET', '/live', 200, 12);
    registry.httpCompleted('POST', '/v1/chat/completions', 503, 1200);
    registry.providerCompleted('openai', 'success', 300);
    registry.providerCompleted('openai', 'error', 100);
    const text = registry.render();
    expect(text).toContain('orchestra_http_requests_total 2');
    expect(text).toContain('route="/live",status="200"');
    expect(text).toContain('orchestra_http_request_duration_ms_bucket');
    expect(text).toContain('le="+Inf"');
    expect(text).toContain('orchestra_provider_requests_total{provider="openai",outcome="success"} 1');
    expect(text).toContain('orchestra_http_errors_total 1');
  });
});

describe('security headers', () => {
  it('sets hardening headers and HSTS only in production', async () => {
    const app = Fastify();
    registerSecurityHeaders(app, 'production');
    app.get('/x', async () => ({ ok: true }));
    const res = await app.inject({ method: 'GET', url: '/x' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
    await app.close();

    const dev = Fastify();
    registerSecurityHeaders(dev, 'development');
    dev.get('/x', async () => ({ ok: true }));
    const devRes = await dev.inject({ method: 'GET', url: '/x' });
    expect(devRes.headers['strict-transport-security']).toBeUndefined();
    await dev.close();
  });
});

describe('shapeCostBreakdown', () => {
  it('normalises and sorts by cost', () => {
    const rows = shapeCostBreakdown([
      { providerId: 'p1', modelId: 'm1', _count: { _all: 2 }, _sum: { cost: '1.5', inputTokens: 10, outputTokens: 5 } },
      { providerId: 'p2', modelId: 'm2', _count: { _all: 1 }, _sum: { cost: 3, inputTokens: null, outputTokens: null } },
    ]);
    expect(rows[0]).toMatchObject({ providerId: 'p2', totalCost: 3, inputTokens: 0 });
    expect(rows[1]).toMatchObject({ providerId: 'p1', totalCost: 1.5, requestCount: 2 });
  });
});
