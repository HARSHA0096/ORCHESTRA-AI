import { describe, expect, it } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from './circuit-breaker.js';

const retryable = () =>
  Object.assign(new Error('boom'), { retryable: true, errorCode: 'X' });

describe('CircuitBreaker', () => {
  it('opens after threshold retryable failures and fails fast', async () => {
    const breaker = new CircuitBreaker('openai', { failureThreshold: 2, resetTimeoutMs: 1000 });
    await expect(breaker.execute(async () => { throw retryable(); })).rejects.toThrow('boom');
    await expect(breaker.execute(async () => { throw retryable(); })).rejects.toThrow('boom');
    expect(breaker.getState()).toBe('open');
    await expect(breaker.execute(async () => 'ok')).rejects.toBeInstanceOf(CircuitOpenError);
  });

  it('half-opens after reset timeout and closes on success', async () => {
    let now = 0;
    const breaker = new CircuitBreaker('demo', {
      failureThreshold: 1,
      resetTimeoutMs: 1000,
      now: () => now,
    });
    await expect(breaker.execute(async () => { throw retryable(); })).rejects.toThrow();
    now = 1001;
    expect(breaker.getState()).toBe('half-open');
    await expect(breaker.execute(async () => 'ok')).resolves.toBe('ok');
    expect(breaker.getState()).toBe('closed');
    expect(breaker.snapshot().consecutiveFailures).toBe(0);
  });

  it('does not trip on non-retryable errors', async () => {
    const breaker = new CircuitBreaker('claude', { failureThreshold: 1 });
    const err = Object.assign(new Error('not connected'), { retryable: false });
    await expect(breaker.execute(async () => { throw err; })).rejects.toThrow('not connected');
    expect(breaker.getState()).toBe('closed');
  });
});
