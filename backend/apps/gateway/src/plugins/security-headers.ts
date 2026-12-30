import type { FastifyInstance } from 'fastify';

/**
 * Explicit security headers on top of @fastify/helmet (whose CSP stays
 * disabled for Swagger UI). HSTS is production-only so local HTTP dev
 * is not broken. /docs gets SAMEORIGIN framing for Swagger UI.
 */
// The gateway uses a custom Pino logger, so its FastifyInstance generics differ
// from Fastify's default logger type.
export function registerSecurityHeaders(
  app: FastifyInstance<any, any, any, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  environment: string,
): void {
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header(
      'x-frame-options',
      request.url.startsWith('/docs') ? 'SAMEORIGIN' : 'DENY',
    );
    reply.header(
      'permissions-policy',
      'camera=(), microphone=(), geolocation=(), payment=()',
    );
    reply.header('cross-origin-resource-policy', 'same-site');
    if (environment === 'production') {
      reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
  });
}
