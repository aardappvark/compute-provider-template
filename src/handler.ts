/**
 * Provider handler — the only file you should need to customize.
 *
 * The marketplace's routing layer sends invocations to your /invoke
 * endpoint. The HTTP server (server.ts) validates the request,
 * verifies the marketplace's signature, and calls your handler.
 *
 * Your handler:
 *   1. Receives an InvocationRequest (typed)
 *   2. Does the actual compute (call an LLM, run a model, query a service)
 *   3. Returns an InvocationResponse with the output + cost
 *
 * The marketplace's L1/L2/L3 audit pipeline will independently verify
 * your output against the buyer's declared output schema. You don't
 * run the audit; you just produce defensible outputs.
 *
 * Failure modes:
 *   - Throw any Error → marketplace marks invocation failed, refunds
 *     the buyer, no bond impact
 *   - Return output that fails L1/L2 audit → bond NOT slashed (AI
 *     audits aren't ground truth)
 *   - Return output that fails L3 audit (human Schelling vote) →
 *     bond slashed 10% per fail
 *   - Falsify attestation proof (attested mode) → bond slashed 50%
 *     + immediate suspension
 *
 * For the full lifecycle + audit pipeline + slashing rules, see:
 *   inferlane-byok/commercial/COMPUTE_TRUST_POSTURE.md
 */

import type { InvocationRequest, InvocationResponse } from './types.js';

/**
 * Echo handler — the default implementation, used by the example
 * provider. Returns a structured-extraction-style stub regardless of
 * input. Useful as a "is my server wired up correctly" smoke test;
 * NEVER use as a real provider — it will fail every audit.
 *
 * REPLACE THIS with your actual compute logic. Common patterns:
 *
 *   - For json-extraction:    call Claude Haiku with a structured-output prompt
 *   - For embedding:          call Voyage / OpenAI embeddings API
 *   - For classification:     call Haiku with the buyer's label set in the prompt
 *   - For code-generation:    call Sonnet with the buyer's spec + test suite
 *
 * Your implementation typically:
 *   1. Parses req.input
 *   2. Calls your upstream model / service
 *   3. Validates the output against req.outputSchema before returning
 *   4. Reports an honest costUsdCents (don't pad — the marketplace
 *      compares your reported cost against your declared pricing)
 */
export async function handleInvocation(
  req: InvocationRequest,
): Promise<InvocationResponse> {
  const startTime = Date.now();

  // ─── Replace this stub with your actual compute ──────────────────
  //
  // Echo provider returns a hardcoded structure that matches the
  // common json-extraction shape. It will fail audit for any real
  // task because the values aren't derived from the input.
  //
  const output =
    req.taskType === 'embedding'
      ? { embedding: new Array(1536).fill(0), model: 'echo/0', dimensions: 1536 }
      : req.taskType === 'classification'
        ? { labels: [{ label: 'echo', confidence: 1.0 }] }
        : req.taskType === 'json-extraction' ||
            req.taskType === 'extraction' ||
            req.taskType === 'structured-markdown'
          ? { echo: req.input.slice(0, 200) }
          : { echo: req.input.slice(0, 200) };
  //
  // ─────────────────────────────────────────────────────────────────

  return {
    invocationId: req.invocationId,
    output,
    costUsdCents: 1, // honest reporting required
    providerLatencyMs: Date.now() - startTime,
    metadata: {
      providerVersion: '@inferlane/compute-provider-template@0.1.0',
      handlerImplementation: 'echo (REPLACE ME)',
    },
  };
}

/**
 * Health-check handler. The marketplace pings this every minute via the
 * URL declared in your RegisterProviderInput.healthCheckUrl. Must
 * return within 2s, must return 200 + { status: "ok" } when healthy.
 *
 * Implement against your real upstream dependencies — e.g. test that
 * your Anthropic API key still works, your GPU pool has capacity, etc.
 */
export async function handleHealthCheck(): Promise<{
  status: 'ok' | 'degraded' | 'down';
  upstreamLatencyMs?: number;
  notes?: string;
}> {
  // ─── Replace with real upstream health probe ─────────────────────
  return { status: 'ok' };
  // ─────────────────────────────────────────────────────────────────
}

/**
 * Audit ping handler. The marketplace POSTs to /audit on your server
 * when an L1/L2/L3 audit completes against one of your invocations.
 *
 * The marketplace authoritatively handles bond impact + reputation
 * updates server-side. This handler is for your local observability —
 * log it, update your dashboard, alert your team if fail rate spikes.
 */
export async function handleAuditPing(audit: {
  auditId: string;
  invocationId: string;
  tier: 'L1' | 'L2' | 'L3';
  outcome: 'pass' | 'fail' | 'escalate';
  reason: string;
}): Promise<void> {
  // ─── Replace with your alerting / dashboard integration ──────────
  console.log(
    `[audit] ${audit.tier} ${audit.outcome} · invocation ${audit.invocationId} · ${audit.reason}`,
  );
  // ─────────────────────────────────────────────────────────────────
}
