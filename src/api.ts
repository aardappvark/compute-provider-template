/**
 * Marketplace API client — Compute side.
 *
 * Thin wrapper over fetch() with auth headers, JSON serialisation, and
 * shape-validated responses via zod schemas in types.ts.
 *
 * What this client does:
 *   - register / deregister provider
 *   - top-up + read wallet (useful for testing as a buyer)
 *   - report invocation completion (when not serving via the inbound
 *     /invocation webhook pattern)
 *   - read your own provider status + audit history
 *
 * What this client does NOT do:
 *   - serve invocations (that's an inbound HTTP server — see server.ts)
 *   - run the audit pipeline (the marketplace handles L1/L2/L3)
 *   - manage your bond top-ups (use the Stripe Connect dashboard)
 */

import {
  ProviderRecordSchema,
  RegisterProviderInputSchema,
  type ProviderRecord,
  type RegisterProviderInput,
} from './types.js';

export class MarketplaceApiError extends Error {
  constructor(
    public status: number,
    public body: unknown,
    message: string,
  ) {
    super(message);
    this.name = 'MarketplaceApiError';
  }
}

export class MarketplaceApi {
  constructor(
    private readonly baseUrl: string,
    private readonly ilKey: string,
  ) {}

  private async request<T>(
    path: string,
    init: RequestInit & { schema?: { parse(input: unknown): T } } = {},
  ): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, '')}${path}`;
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.ilKey}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(url, { ...init, headers });
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    if (!res.ok) {
      const message =
        (parsed && typeof parsed === 'object' && parsed !== null && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : null) ?? `HTTP ${res.status} from ${path}`;
      throw new MarketplaceApiError(res.status, parsed, message);
    }
    return init.schema ? init.schema.parse(parsed) : (parsed as T);
  }

  /* ─── Provider registration ────────────────────────────────── */

  async registerProvider(input: RegisterProviderInput): Promise<ProviderRecord> {
    const validated = RegisterProviderInputSchema.parse(input);
    return this.request<ProviderRecord>('/api/exchange/compute/providers', {
      method: 'POST',
      body: JSON.stringify(validated),
      schema: ProviderRecordSchema,
    });
  }

  async getProvider(providerId: string): Promise<ProviderRecord> {
    return this.request<ProviderRecord>(
      `/api/exchange/compute/providers/${encodeURIComponent(providerId)}`,
      { schema: ProviderRecordSchema },
    );
  }

  async deregisterProvider(providerId: string): Promise<{ deregisteredAt: string }> {
    return this.request<{ deregisteredAt: string }>(
      `/api/exchange/compute/providers/${encodeURIComponent(providerId)}`,
      { method: 'DELETE' },
    );
  }

  /* ─── Wallet (useful for testing as a buyer) ──────────────── */

  async walletBalance(): Promise<{
    balanceUsdCents: string;
    pendingHoldsUsdCents: string;
    currentTier: string;
  }> {
    return this.request('/api/exchange/compute/wallet');
  }

  async walletTopup(amountUsdCents: number): Promise<{
    checkoutUrl?: string;
    balanceUsdCents: string;
  }> {
    return this.request('/api/exchange/compute/wallet/topup', {
      method: 'POST',
      body: JSON.stringify({ amountUsdCents }),
    });
  }

  /* ─── Audit history ───────────────────────────────────────── */

  async auditHistory(providerId: string, limit = 50): Promise<{
    audits: Array<{
      id: string;
      invocationId: string;
      tier: string;
      outcome: string;
      reason: string;
      startedAt: string;
      completedAt: string | null;
    }>;
  }> {
    return this.request(
      `/api/exchange/compute/audits?providerId=${encodeURIComponent(providerId)}&limit=${limit}`,
    );
  }
}
