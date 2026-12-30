import { describe, expect, it, vi } from 'vitest';

vi.mock('@orchestra/config', () => ({
  config: { apiKey: {}, demo: { enabled: false } },
}));

import {
  ClaudeAdapter,
  GeminiAdapter,
  ProviderNotConnectedError,
} from './adapters/index.js';
import { DemoAdapter } from './adapters/demo.adapter.js';
import { ProviderManager } from './provider-manager.js';
import type { ExecutionContext } from '../shared/types.js';

function ctx(): ExecutionContext {
  return {
    requestId: 'r1',
    correlationId: 'c1',
    executionId: 'e1',
    requestType: 'chat',
    streaming: false,
    status: 'received',
    retryCount: 0,
    maxRetries: 0,
    currentStage: 'provider',
    stages: [],
    timestamp: new Date().toISOString(),
    startedAt: Date.now(),
    executionDurationMs: 0,
    headers: {},
    ipAddress: '127.0.0.1',
    userAgent: 'test',
    messages: [{ role: 'user', content: 'hi' }],
    metadata: {},
    customMetadata: {},
  };
}

describe('stub provider safety', () => {
  it('reports not-connected and unhealthy', async () => {
    const adapter = new ClaudeAdapter(false);
    expect(adapter.connectionStatus).toBe('not-connected');
    await expect(adapter.health()).resolves.toBe(false);
  });

  it('throws typed error instead of fake response outside demo mode', async () => {
    await expect(new ClaudeAdapter(false).generate(ctx())).rejects.toMatchObject({
      name: 'ProviderNotConnectedError',
      errorCode: 'PROVIDER_NOT_CONNECTED',
      statusCode: 503,
      retryable: false,
    });
    await expect(new GeminiAdapter(false).generate(ctx())).rejects.toBeInstanceOf(
      ProviderNotConnectedError,
    );
  });

  it('stream throws instead of fake chunks outside demo mode', async () => {
    const collect = async () => {
      for await (const _chunk of new ClaudeAdapter(false).stream(ctx())) {
        // should never yield
      }
    };
    await expect(collect()).rejects.toMatchObject({ errorCode: 'PROVIDER_NOT_CONNECTED' });
  });

  it('preserves clearly-marked stub response in demo mode', async () => {
    const result = await new ClaudeAdapter(true).generate(ctx());
    expect(result.metadata).toMatchObject({ stub: true, status: 'not-connected' });
    await expect(new ClaudeAdapter(true).health()).resolves.toBe(false);
  });

  it('manager separates usable from not-connected providers', async () => {
    const manager = new ProviderManager();
    manager.registerProvider(new DemoAdapter());
    manager.registerProvider(new ClaudeAdapter(false));
    expect(manager.listUsableProviders().map((p) => p.name)).toEqual(['demo']);
    expect(manager.listNotConnectedProviders().map((p) => p.name)).toEqual(['claude']);
    const info = await manager.getProviderInfo('claude');
    expect(info.status).toBe('not-connected');
    expect(info.connectionStatus).toBe('not-connected');
  });
});
