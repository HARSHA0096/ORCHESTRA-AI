import { BasePipelineStage } from '../pipeline-stage.interface.js';
import type { ExecutionContext } from '../../shared/types.js';
import { ProviderManager } from '../../providers/provider-manager.js';
import { middlewareEventBus, MiddlewareEventBus } from '../../events/middleware-events.js';
import { logger } from '@orchestra/logger';
import { config } from '@orchestra/config';
import {
  CircuitBreakerRegistry,
  CircuitOpenError,
} from '../../retry/circuit-breaker.js';
import { gatewayMetrics } from '../../../plugins/metrics.js';

const log = logger.child({ module: 'stage:provider' });

/**
 * Provider Stage — executes the AI request against the resolved provider.
 * Uses the provider adapter interface for full provider independence.
 */
export class ProviderStage extends BasePipelineStage {
  readonly name = 'provider';
  readonly description = 'Executes the AI request against the resolved provider';
  readonly order = 50;

  private readonly breakers: CircuitBreakerRegistry;

  constructor(
    private readonly providerManager: ProviderManager,
    breakers?: CircuitBreakerRegistry,
  ) {
    super();
    this.breakers = breakers ?? new CircuitBreakerRegistry();
  }

  /**
   * Fallback chain after the primary provider. Only providers that can
   * really serve are eligible: demo (demo mode only) and connected real
   * adapters. Stub/not-connected providers are never fallbacks, and a
   * not-connected primary is never silently replaced — it errors clearly.
   * Limits: no cost/latency scoring yet (no live per-provider latency
   * store); order is demo-then-connected, documented in README.
   */
  private fallbackChain(primary: string): Array<{ provider: string; model: string }> {
    const chain: Array<{ provider: string; model: string }> = [];
    if (primary !== 'demo' && config.demo?.enabled) {
      chain.push({ provider: 'demo', model: 'orchestra-demo-model' });
    }
    for (const adapter of this.providerManager.listUsableProviders()) {
      if (adapter.name === primary || adapter.connectionStatus !== 'connected') continue;
      chain.push({
        provider: adapter.name,
        model: adapter.name === 'openai' ? 'gpt-4o-mini' : 'default',
      });
    }
    return chain;
  }

  async execute(context: ExecutionContext): Promise<ExecutionContext> {
    const primary = context.resolvedProvider ?? context.provider ?? 'openai';
    const primaryModel = context.resolvedModel ?? context.model;
    const attempts = [
      { provider: primary, model: primaryModel },
      ...this.fallbackChain(primary),
    ];
    let lastError: unknown;
    for (let i = 0; i < attempts.length; i += 1) {
      const attempt = attempts[i]!;
      context.resolvedProvider = attempt.provider;
      if (attempt.model) context.resolvedModel = attempt.model;
      try {
        const result = await this.executeOnProvider(context);
        context.metadata['fallbackUsed'] = i > 0;
        if (i > 0) context.metadata['fallbackFrom'] = primary;
        context.metadata['circuitBreakers'] = this.breakers.snapshots();
        return result;
      } catch (error) {
        lastError = error;
        const code = (error as { errorCode?: string } | null)?.errorCode;
        const retryable = (error as { retryable?: boolean } | null)?.retryable;
        const chunksEmitted = context.metadata['streamChunksEmitted'] === true;
        // Never silently replace a not-connected provider, never fall back
        // after streaming chunks reached the client, only on retryable or
        // circuit-open failures with another eligible provider left.
        if (
          code === 'PROVIDER_NOT_CONNECTED' ||
          chunksEmitted ||
          i === attempts.length - 1 ||
          !(retryable === true || error instanceof CircuitOpenError)
        ) {
          throw error;
        }
        log.warn(
          { requestId: context.requestId, from: attempt.provider, error: code },
          'Provider failed; trying fallback provider',
        );
        context.error = undefined;
      }
    }
    throw lastError;
  }

  private async executeOnProvider(context: ExecutionContext): Promise<ExecutionContext> {
    const providerName = context.resolvedProvider ?? context.provider ?? 'openai';
    const modelName = context.resolvedModel ?? context.model ?? 'gpt-4o';

    log.info(
      {
        requestId: context.requestId,
        provider: providerName,
        model: modelName,
        streaming: context.streaming,
      },
      'Provider stage executing',
    );

    const adapter = this.providerManager.resolveProvider(providerName);
    if (adapter && adapter.connectionStatus === 'not-connected' && !config.demo?.enabled) {
      // Clear typed error from the adapter itself; do not route to stubs.
      await adapter.generate(context);
    }
    if (!adapter) {
      throw new Error(
        `Provider "${providerName}" not found. Available: ${this.providerManager.getProviderNames().join(', ')}`,
      );
    }

    // Emit provider selected event
    middlewareEventBus.emit('provider.selected', {
      ...MiddlewareEventBus.createBasePayload(context),
      provider: providerName,
      model: modelName,
      resolvedProvider: context.resolvedProvider,
      resolvedModel: context.resolvedModel,
    });

    // Emit provider started
    middlewareEventBus.emit('provider.started', {
      ...MiddlewareEventBus.createBasePayload(context),
      provider: providerName,
      model: modelName,
    });

    const providerStart = Date.now();

    const breaker = this.breakers.forProvider(providerName);
    try {
      breaker.assertClosed();
      if (context.streaming) {
        // For streaming, collect chunks into a full response
        let fullContent = '';
        let chunkCount = 0;
        let streamUsage:
          { promptTokens: number; completionTokens: number; totalTokens: number } | undefined;

        middlewareEventBus.emit('streaming.started', {
          ...MiddlewareEventBus.createBasePayload(context),
          provider: providerName,
          model: modelName,
        });

        for await (const chunk of adapter.stream(context)) {
          fullContent += chunk.content;
          chunkCount++;
          if (chunk.usage) streamUsage = chunk.usage;
          context.metadata['streamChunksEmitted'] = true;
          context.onStreamChunk?.(chunk);
        }

        const latencyMs = Date.now() - providerStart;

        middlewareEventBus.emit('streaming.completed', {
          ...MiddlewareEventBus.createBasePayload(context),
          provider: providerName,
          model: modelName,
          chunkCount,
          totalDurationMs: latencyMs,
        });

        context.providerResponse = {
          content: fullContent,
          provider: providerName,
          model: modelName,
          finishReason: 'stop',
          usage: streamUsage ?? {
            promptTokens: context.promptMetadata?.promptTokenEstimate ?? 0,
            completionTokens: Math.max(1, Math.ceil(fullContent.length / 4)),
            totalTokens:
              (context.promptMetadata?.promptTokenEstimate ?? 0) +
              Math.max(1, Math.ceil(fullContent.length / 4)),
          },
          latencyMs,
          metadata: { streaming: true, chunkCount },
        };
      } else {
        const response = await adapter.generate(context);
        response.latencyMs = Date.now() - providerStart;
        context.providerResponse = response;
      }

      const latencyMs = Date.now() - providerStart;

      middlewareEventBus.emit('provider.completed', {
        ...MiddlewareEventBus.createBasePayload(context),
        provider: providerName,
        model: modelName,
        latencyMs,
        usage: context.providerResponse?.usage,
      });

      breaker.recordSuccess();
      gatewayMetrics.providerCompleted(providerName, 'success', latencyMs);
      log.info(
        { requestId: context.requestId, provider: providerName, latencyMs },
        'Provider execution completed',
      );
    } catch (error) {
      const retryableForBreaker = (error as { retryable?: boolean } | null)?.retryable;
      if (retryableForBreaker === true && !(error instanceof CircuitOpenError)) {
        breaker.recordFailure();
      }
      gatewayMetrics.providerCompleted(providerName, 'error', Date.now() - providerStart);
      log.error(
        { requestId: context.requestId, provider: providerName, err: error },
        'Provider execution failed',
      );

      const providerError = error as Error & {
        errorCode?: string;
        statusCode?: number;
        retryable?: boolean;
      };

      context.error = {
        code: providerError.errorCode ?? 'PROVIDER_ERROR',
        message: error instanceof Error ? error.message : 'Provider request failed',
        provider: providerName,
        retryable:
          providerError.retryable ??
          (providerError.statusCode === undefined ||
            providerError.statusCode >= 500 ||
            providerError.statusCode === 429),
        statusCode: providerError.statusCode ?? 500,
        timestamp: new Date().toISOString(),
        stage: 'provider',
      };

      throw error;
    }

    return context;
  }
}
