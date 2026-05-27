/**
 * Shared types for the Compute provider template. These mirror the
 * marketplace API shapes — keep in sync with
 * `inferlane-byok/src/lib/exchange/compute-*.ts` and the schema in
 * `inferlane-byok/prisma/schema.prisma` (Phase 1.5).
 *
 * If the marketplace publishes an OpenAPI spec or typed SDK in the
 * future, this file should be replaced by the generated types.
 *
 * Companion design docs in `inferlane-byok/commercial/`:
 *   - PHASE_1_5_COMPUTE_DESIGN.md
 *   - COMPUTE_RUBRIC_LIBRARY.md
 *   - COMPUTE_TRUST_POSTURE.md
 *   - COMPUTE_PRICING.md
 */

import { z } from 'zod';

/** The six output types supported at launch. Free-form text excluded. */
export const TaskTypeSchema = z.enum([
  'json-extraction',
  'embedding',
  'classification',
  'code-generation',
  'structured-markdown',
  'extraction',
]);
export type TaskType = z.infer<typeof TaskTypeSchema>;

/** Three execution modes per invocation. */
export const ExecutionModeSchema = z.enum(['single', 'replicated', 'attested']);
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;

/** Per-task-type pricing across the 3 modes, in USD cents. */
export const ModePricingSchema = z.object({
  single: z.number().int().nonnegative(),
  replicated: z.number().int().nonnegative(),
  attested: z.number().int().nonnegative().optional(),
});
export type ModePricing = z.infer<typeof ModePricingSchema>;

/** Pricing matrix: { taskType: ModePricing }. */
export const PricingPerCallSchema = z.record(TaskTypeSchema, ModePricingSchema);
export type PricingPerCall = z.infer<typeof PricingPerCallSchema>;

/** TEE attestation backends a provider can support. */
export const AttestationCapabilitySchema = z.enum([
  'azure-as',
  'intel-tdx',
  'amd-sev-snp',
  'nvidia-cc',
]);
export type AttestationCapability = z.infer<typeof AttestationCapabilitySchema>;

/** Provider status — matches `MarketplaceComputeProvider.status` in the schema. */
export const ProviderStatusSchema = z.enum([
  'probationary',
  'active',
  'suspended',
  'withdrawn',
]);
export type ProviderStatus = z.infer<typeof ProviderStatusSchema>;

/** Provider self-registration request body. */
export const RegisterProviderInputSchema = z.object({
  displayName: z.string().min(2).max(64),
  endpoints: z.record(TaskTypeSchema, z.string().url()),
  supportedTaskTypes: z.array(TaskTypeSchema).min(1),
  pricingPerCallUsdCents: PricingPerCallSchema,
  attestationCapabilities: z.array(AttestationCapabilitySchema).default([]),
  /**
   * URL the marketplace will use to ping for health checks +
   * latency probes. Must return 200 + { status: "ok" } within 2s.
   */
  healthCheckUrl: z.string().url(),
});
export type RegisterProviderInput = z.infer<typeof RegisterProviderInputSchema>;

/** Provider record returned by the marketplace after registration. */
export const ProviderRecordSchema = z.object({
  id: z.string(),
  userId: z.string(),
  displayName: z.string(),
  status: ProviderStatusSchema,
  bondUsdCents: z.coerce.bigint(),
  reputationScore: z.number(),
  spotAuditRate: z.number(),
  probationCallsRemaining: z.number().int(),
  attestationCapabilities: z.array(AttestationCapabilitySchema),
  createdAt: z.string().datetime(),
});
export type ProviderRecord = z.infer<typeof ProviderRecordSchema>;

/** Inbound invocation payload from the marketplace to the provider. */
export const InvocationRequestSchema = z.object({
  invocationId: z.string(),
  taskType: TaskTypeSchema,
  mode: ExecutionModeSchema,
  /**
   * Opaque to the marketplace — the buyer's actual input (prompt,
   * text, image-bytes-base64, etc.). Validate against your own
   * expectations.
   */
  input: z.string(),
  /** JSON Schema for the expected output (declared by the buyer's rubric). */
  outputSchema: z.unknown(),
  /** Tolerance profile selected by the buyer. */
  toleranceProfile: z.enum(['strict', 'default', 'loose']).default('default'),
  /** Buyer-set ceiling on per-call cost. */
  maxCostUsdCents: z.number().int().positive().optional(),
  /** Routing metadata: which replicas this invocation is paired with (replicated mode). */
  replicaPeers: z.array(z.string()).default([]),
  /**
   * Bearer token signed by the marketplace, proves this request came
   * from the marketplace routing layer and not a malicious caller.
   * Verify before serving.
   */
  marketplaceAuthToken: z.string(),
  /** Hard deadline (ISO-8601) by which the provider must return. */
  deadlineAt: z.string().datetime(),
});
export type InvocationRequest = z.infer<typeof InvocationRequestSchema>;

/** Outbound invocation response from provider to marketplace. */
export const InvocationResponseSchema = z.object({
  invocationId: z.string(),
  /**
   * The actual output — must conform to outputSchema in the request.
   * The marketplace will run L1/L2 verification before forwarding to
   * the buyer.
   */
  output: z.unknown(),
  /** Actual cost charged to buyer (must be ≤ provider's declared pricing). */
  costUsdCents: z.number().int().nonnegative(),
  /**
   * Provider-reported latency (ms). The marketplace also measures
   * end-to-end latency from request to response; large discrepancies
   * may trigger investigation.
   */
  providerLatencyMs: z.number().int().nonnegative(),
  /**
   * For attested mode only: cryptographic attestation blob covering
   * the binary that ran + input hash + output hash + platform
   * identity. The marketplace verifies before forwarding to buyer.
   */
  attestationProof: z.string().optional(),
  /** Optional provider-side metadata returned in the receipt. */
  metadata: z.record(z.string(), z.string()).optional(),
});
export type InvocationResponse = z.infer<typeof InvocationResponseSchema>;

/** Audit ping from the marketplace asking for invocation re-verification. */
export const AuditPingSchema = z.object({
  auditId: z.string(),
  invocationId: z.string(),
  tier: z.enum(['L1', 'L2', 'L3']),
  outcome: z.enum(['pass', 'fail', 'escalate']),
  reason: z.string(),
  bondImpactUsdCents: z.coerce.bigint(),
  reputationDelta: z.number(),
  marketplaceAuthToken: z.string(),
});
export type AuditPing = z.infer<typeof AuditPingSchema>;

/** Provider self-config (loaded from env or config file at startup). */
export interface ProviderConfig {
  /** Bearer key for marketplace authentication (provisioned at /dashboard/settings). */
  ilKey: string;
  /** Marketplace base URL. Default: https://exchange.inferlane.dev */
  marketplaceUrl: string;
  /** Provider's bind address. */
  bindHost: string;
  bindPort: number;
  /** Path prefix the provider serves invocations under. */
  pathPrefix: string;
  /** Provider registration details (from register-provider step). */
  providerId?: string;
  registration?: RegisterProviderInput;
}
