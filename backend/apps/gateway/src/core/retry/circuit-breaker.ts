// ──────────────────────────────────────────────────────────────
// Orchestra AI — Per-provider circuit breaker
// Closed → (failureThreshold consecutive retryable failures) → Open
// Open → (resetTimeoutMs elapsed) → Half-open (one trial request)
// Half-open success → Closed; half-open failure → Open again.
// State is process-local; a multi-instance deployment should move
// this to Redis. That limitation is documented, not hidden.
// ──────────────────────────────────────────────────────────────

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  resetTimeoutMs?: number;
  /** Injectable clock for tests. */
  now?: () => number;
}

export class CircuitOpenError extends Error {
  readonly statusCode = 503;
  readonly errorCode = 'PROVIDER_CIRCUIT_OPEN';
  readonly retryable = true;
  readonly provider: string;

  constructor(provider: string) {
    super(`Circuit breaker is open for provider "${provider}"; failing fast.`);
    this.name = 'CircuitOpenError';
    this.provider = provider;
  }
}

export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private consecutiveFailures = 0;
  private openedAt = 0;
  private halfOpenTrialInFlight = false;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;

  constructor(
    private readonly provider: string,
    options: CircuitBreakerOptions = {},
  ) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    this.now = options.now ?? Date.now;
  }

  getState(): CircuitState {
    if (this.state === 'open' && this.now() - this.openedAt >= this.resetTimeoutMs) {
      return 'half-open';
    }
    return this.state;
  }

  snapshot(): { provider: string; state: CircuitState; consecutiveFailures: number } {
    return {
      provider: this.provider,
      state: this.getState(),
      consecutiveFailures: this.consecutiveFailures,
    };
  }

  /** Throws CircuitOpenError when the breaker is open (fail fast). */
  assertClosed(): void {
    const state = this.getState();
    if (state === 'open') {
      throw new CircuitOpenError(this.provider);
    }
    if (state === 'half-open') {
      if (this.halfOpenTrialInFlight) {
        throw new CircuitOpenError(this.provider);
      }
      this.state = 'half-open';
      this.halfOpenTrialInFlight = true;
    }
  }

  recordSuccess(): void {
    this.state = 'closed';
    this.consecutiveFailures = 0;
    this.halfOpenTrialInFlight = false;
  }

  /** Only retryable/provider-side failures should be recorded here. */
  recordFailure(): void {
    this.halfOpenTrialInFlight = false;
    this.consecutiveFailures += 1;
    if (this.state === 'half-open' || this.consecutiveFailures >= this.failureThreshold) {
      this.state = 'open';
      this.openedAt = this.now();
    }
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    this.assertClosed();
    try {
      const result = await operation();
      this.recordSuccess();
      return result;
    } catch (error) {
      const retryable = (error as { retryable?: boolean } | null)?.retryable;
      if (retryable === true) {
        this.recordFailure();
      } else {
        // Non-retryable errors (auth, validation, not-connected) do not
        // trip the breaker, but a half-open trial slot must be released.
        this.halfOpenTrialInFlight = false;
        if (this.state === 'half-open') this.state = 'open';
      }
      throw error;
    }
  }
}

/** Lazily-created breakers, one per provider name. */
export class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>();

  constructor(private readonly options: CircuitBreakerOptions = {}) {}

  forProvider(provider: string): CircuitBreaker {
    let breaker = this.breakers.get(provider);
    if (!breaker) {
      breaker = new CircuitBreaker(provider, this.options);
      this.breakers.set(provider, breaker);
    }
    return breaker;
  }

  snapshots(): Array<{ provider: string; state: CircuitState; consecutiveFailures: number }> {
    return Array.from(this.breakers.values()).map((breaker) => breaker.snapshot());
  }
}
