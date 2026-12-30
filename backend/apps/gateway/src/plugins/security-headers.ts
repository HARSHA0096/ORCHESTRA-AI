interface HookableApp {
  addHook(
    name: 'onSend',
    hook: (
      request: { url: string },
      reply: { header(name: string, value: string): unknown },
    ) => Promise<void>,
  ): unknown;
}

/**
 * Explicit security headers on top of @fastify/helmet (whose CSP stays
 * disabled for Swagger UI). HSTS is production-only so local HTTP dev
 * is not broken. /docs gets SAMEORIGIN framing for Swagger UI.
 */
export function registerSecurityHeaders(app: HookableApp, environment: string): void {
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
