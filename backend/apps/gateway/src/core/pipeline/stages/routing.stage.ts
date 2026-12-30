import { BasePipelineStage } from '../pipeline-stage.interface.js';
import type { ExecutionContext } from '../../shared/types.js';
import { logger } from '@orchestra/logger';
import { config } from '@orchestra/config';

const log = logger.child({ module: 'stage:routing' });

/**
 * Routing Stage — resolves the provider and model to use.
 * Pass-through primary selection (requested provider/model, demo models
 * to demo). Resilience lives in ProviderStage: per-provider circuit
 * breaker plus fallback to demo (demo mode) / connected providers on
 * retryable failures. Limits: no cost/latency scoring or load balancing
 * yet — there is no live per-provider latency/cost store to score from;
 * stub providers are never routed to outside demo mode.
 */
export class RoutingStage extends BasePipelineStage {
  readonly name = 'routing';
  readonly description = 'Model routing and provider selection';
  readonly order = 40;

  async execute(context: ExecutionContext): Promise<ExecutionContext> {
    log.debug(
      { requestId: context.requestId, provider: context.provider, model: context.model },
      'Routing (pass-through primary; breaker/fallback in provider stage)',
    );

    // Default: pass-through — use whatever the client specified
    const requestedModel = context.model ?? 'orchestra-demo-model';
    const demoRequested =
      requestedModel.startsWith('orchestra-demo') ||
      requestedModel === 'orchestra-fast-demo' ||
      requestedModel === 'orchestra-reasoning-demo';
    context.resolvedProvider =
      demoRequested || (!context.provider && config.demo?.enabled)
        ? 'demo'
        : (context.provider ?? 'openai');
    context.resolvedModel = requestedModel;

    context.metadata['routingStrategy'] = 'pass-through+circuit-breaker-fallback';
    context.metadata['routedProvider'] = context.resolvedProvider;
    context.metadata['routedModel'] = context.resolvedModel;
    return context;
  }
}
