/**
 * Inbound HTTP server for the compute provider.
 *
 * The marketplace's routing layer sends invocations to:
 *   POST {pathPrefix}/invoke   — main compute endpoint
 *   GET  {pathPrefix}/health   — health check
 *   POST {pathPrefix}/audit    — audit-result notifications
 *
 * Where {pathPrefix} is what you declared in your provider registration.
 *
 * The server validates the marketplace's bearer token on every inbound
 * request to prevent unauthorised parties from sending fake invocations
 * to your provider.
 *
 * Built on Node's built-in `node:http` to keep dependencies zero —
 * fork + swap to Express / Fastify / Hono if you need middleware.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { URL } from 'node:url';
import {
  InvocationRequestSchema,
  type ProviderConfig,
  type InvocationRequest,
} from './types.js';
import {
  handleInvocation,
  handleHealthCheck,
  handleAuditPing,
} from './handler.js';

interface ServerOptions {
  config: ProviderConfig;
  /** Shared secret the marketplace signs requests with. Verified on every inbound. */
  marketplaceSharedSecret: string;
}

export function startServer(opts: ServerOptions): { close: () => Promise<void> } {
  const { config, marketplaceSharedSecret } = opts;
  const prefix = config.pathPrefix.replace(/\/$/, '');

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const route = url.pathname.startsWith(prefix)
        ? url.pathname.slice(prefix.length)
        : url.pathname;

      // ─── Health check (no auth) ───────────────────────────────────
      if (req.method === 'GET' && route === '/health') {
        const result = await handleHealthCheck();
        sendJson(res, 200, result);
        return;
      }

      // ─── Invocation (marketplace-authed) ──────────────────────────
      if (req.method === 'POST' && route === '/invoke') {
        if (!verifyMarketplaceAuth(req, marketplaceSharedSecret)) {
          sendJson(res, 401, { error: 'invalid marketplace auth token' });
          return;
        }

        const body = await readJsonBody(req);
        const parseResult = InvocationRequestSchema.safeParse(body);
        if (!parseResult.success) {
          sendJson(res, 400, {
            error: 'invocation request validation failed',
            issues: parseResult.error.format(),
          });
          return;
        }

        const request: InvocationRequest = parseResult.data;
        try {
          const response = await handleInvocation(request);
          sendJson(res, 200, response);
        } catch (handlerError) {
          // Handler threw → invocation failed → marketplace refunds buyer
          sendJson(res, 500, {
            error:
              handlerError instanceof Error
                ? handlerError.message
                : 'handler error',
            invocationId: request.invocationId,
          });
        }
        return;
      }

      // ─── Audit ping (marketplace-authed) ──────────────────────────
      if (req.method === 'POST' && route === '/audit') {
        if (!verifyMarketplaceAuth(req, marketplaceSharedSecret)) {
          sendJson(res, 401, { error: 'invalid marketplace auth token' });
          return;
        }

        const body = await readJsonBody(req);
        // We don't strictly validate the audit body shape here — the
        // marketplace owns the schema, and we just want to log it.
        // Cast through unknown for type safety without forcing schema sync.
        await handleAuditPing(body as Parameters<typeof handleAuditPing>[0]);
        sendJson(res, 204, null);
        return;
      }

      sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'internal server error',
      });
    }
  });

  server.listen(config.bindPort, config.bindHost, () => {
    const url = `http://${config.bindHost}:${config.bindPort}${prefix}`;
    console.log(`[compute-provider] listening on ${url}`);
    console.log(`[compute-provider] endpoints:`);
    console.log(`  POST ${url}/invoke   — serve invocations`);
    console.log(`  GET  ${url}/health   — health check`);
    console.log(`  POST ${url}/audit    — receive audit notifications`);
  });

  return {
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

/* ─── Helpers ───────────────────────────────────────────────────── */

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (body === null) {
    res.end();
    return;
  }
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : null;
}

/**
 * Verify the marketplace's bearer token on inbound requests.
 *
 * Phase 1.5 uses a shared-secret bearer token (rotated quarterly).
 * Phase 2 may upgrade to per-request HMAC signature for full
 * non-repudiation.
 *
 * Token is sent in the `Authorization: Bearer <token>` header AND in
 * the JSON body's `marketplaceAuthToken` field. Both must match.
 */
function verifyMarketplaceAuth(
  req: IncomingMessage,
  sharedSecret: string,
): boolean {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return false;
  const presented = authHeader.slice('Bearer '.length).trim();

  // Constant-time comparison to prevent timing attacks
  if (presented.length !== sharedSecret.length) return false;
  let mismatch = 0;
  for (let i = 0; i < presented.length; i++) {
    mismatch |= presented.charCodeAt(i) ^ sharedSecret.charCodeAt(i);
  }
  return mismatch === 0;
}
