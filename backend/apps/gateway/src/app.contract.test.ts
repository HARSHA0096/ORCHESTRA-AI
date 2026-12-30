import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

vi.mock('@orchestra/database', () => ({
  prisma: {
    project: { findFirst: vi.fn().mockResolvedValue(null) },
    provider: { findFirst: vi.fn().mockResolvedValue(null) },
    budget: { findFirst: vi.fn().mockResolvedValue(null) },
    requestEvent: { create: vi.fn().mockResolvedValue({ id: 'evt-1' }) },
    securityEvent: { create: vi.fn() },
  },
  database: { healthCheck: vi.fn().mockResolvedValue(true) },
}));
vi.mock('@orchestra/redis', () => ({
  redis: {
    getClient: vi.fn().mockReturnValue(null),
    healthCheck: vi.fn().mockResolvedValue(true),
  },
}));
vi.mock('@orchestra/config', () => ({
  config: {
    app: { env: 'test', port: 3001, host: '127.0.0.1', logLevel: 'silent' },
    cors: { origins: ['http://localhost:5173'] },
    rateLimit: { max: 100, windowMs: 60000, maxBodySize: 1048576 },
    apiKey: {},
    development: {},
    demo: { enabled: false },
    deployment: { trustProxy: false },
    observability: {},
    jwt: { secret: 'x'.repeat(32), refreshSecret: 'y'.repeat(32), expiry: '15m', refreshExpiry: '7d' },
  },
}));

import { buildApp } from './app.js';

describe('gateway app contract (mocked DB/Redis)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /live returns alive with security headers', async () => {
    const res = await app.inject({ method: 'GET', url: '/live' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'alive' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('GET /ready and /health report healthy mocked dependencies', async () => {
    const ready = await app.inject({ method: 'GET', url: '/ready' });
    expect(ready.statusCode).toBe(200);
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.json()).toMatchObject({ status: 'healthy', demoMode: false });
  });

  it('GET /metrics returns Prometheus text with labelled series', async () => {
    const res = await app.inject({ method: 'GET', url: '/metrics' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('orchestra_http_requests_total');
    expect(res.body).toContain('orchestra_http_request_duration_ms_bucket');
  });

  it('GET /v1/models lists only connected providers (no stubs)', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/models' });
    expect(res.statusCode).toBe(200);
    const owners = (res.json().data as Array<{ owned_by: string }>).map((m) => m.owned_by);
    expect(owners.length).toBeGreaterThan(0);
    expect(new Set(owners)).toEqual(new Set(['openai']));
  });

  it('auth guard rejects unauthenticated provider-health', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/gateway/provider-health' });
    expect(res.statusCode).toBe(401);
  });

  it('unknown route returns typed 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/no-such-route' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });
});
