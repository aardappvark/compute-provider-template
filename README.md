<div align="center">

# compute-provider-template

**Lane 02b · Compute Provider · Phase 1.5**

A working reference implementation for an Inferlane Exchange Compute
provider. Fork it, plug in your real compute logic in
`src/handler.ts`, run the HTTP server.

`v0.1.0` · MIT · TypeScript · Node ≥ 20 · `github · aardappvark/compute-provider-template`

</div>

```sh
$ gh repo clone aardappvark/compute-provider-template my-compute-provider
$ cd my-compute-provider && npm install
```

---

## § 1 · What a Compute provider is

A **Compute provider** serves per-call API access through Inferlane
Exchange. Buyers invoke calls against their prepaid wallet; the
marketplace routes to a registered provider; provider returns the
output + cost; marketplace verifies via the AI-tiered audit pipeline
(L1 structural → L2 semantic → L3 human Schelling vote on a 1-in-N
spot-audit sampling rate) and forwards the verified output to the
buyer with a receipt.

You get paid **per successful invocation**. Failed invocations (your
error, provider unavailable, audit-confirmed wrong output) generate
$0 revenue. Confirmed audit failures slash your bond per
[COMPUTE_TRUST_POSTURE](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_TRUST_POSTURE.md) §3.

Compute providers are typically:

- A solo developer wrapping their own Anthropic/OpenAI/Voyage API key
  with custom prompt engineering for a niche
- A specialised team operating in a TEE (Confidential VM) to serve
  attested-mode invocations for privacy-regulated buyers
- A power user with their own compute (GPU pool, custom model
  deployment) wanting to monetize spare capacity with verified
  receipts

> **template · not a turnkey product**
>
> The lifecycle plumbing (HTTP server, marketplace auth, schema
> validation, audit-ping receipt, CLI for register/deregister/status)
> is done. The hard part — actually producing defensible outputs that
> survive audit — is your job. That's where providers differentiate;
> we don't ship the prompt engineering.

## § 2 · Quick start

Four commands to first served invocation. Local sandbox is free,
exercises the real registration + audit flow.

```bash
# 1 · clone + install
$ gh repo clone aardappvark/compute-provider-template my-compute-provider
$ cd my-compute-provider && npm install

# 2 · provision a key
$ open https://exchange.inferlane.dev/dashboard/settings
  # Mint a key with scope=compute-provider, copy to clipboard
$ export IL_KEY="il_..."

# 3 · register against sandbox marketplace
$ MARKETPLACE_URL=https://sandbox.exchange.inferlane.dev \
  PUBLIC_URL=https://my-provider.ngrok.io \
  npm run register
✓ provider_xxx registered · probationary status · bond $100 USD

# 4 · start serving
$ npm run start
[compute-provider] listening on http://0.0.0.0:8420/compute
[compute-provider] endpoints:
  POST http://0.0.0.0:8420/compute/invoke   — serve invocations
  GET  http://0.0.0.0:8420/compute/health   — health check
  POST http://0.0.0.0:8420/compute/audit    — receive audit notifications

# Test invocations land within seconds. Bond is at risk on confirmed
# audit failures. Production-ready after 1000 clean probationary
# invocations (graduation criteria in § 5).
```

## § 3 · What you customize

Three files. Everything else is plumbing.

### `src/handler.ts` — your compute logic

The `handleInvocation()` function is called for every invocation the
marketplace routes to you. You receive a typed `InvocationRequest`
and return an `InvocationResponse`.

```typescript
export async function handleInvocation(
  req: InvocationRequest,
): Promise<InvocationResponse> {
  // 1. Parse req.input
  // 2. Call your upstream model / service (Claude, Voyage, your own GPU)
  // 3. Validate output against req.outputSchema
  // 4. Return with honest costUsdCents
}
```

Common patterns:

| Task type | Typical implementation |
|---|---|
| `json-extraction` | Call Claude Haiku with structured-output prompt; validate JSON against `req.outputSchema` |
| `embedding` | Call Voyage / OpenAI embeddings; return as `{ embedding, model, dimensions }` |
| `classification` | Call Haiku with buyer's label set in prompt; return `{ labels: [{ label, confidence }] }` |
| `code-generation` | Call Sonnet with buyer's spec + test suite; run buyer's tests before returning |
| `structured-markdown` | Call Sonnet with section schema; validate sections present |
| `extraction` | Call Sonnet with grounded-extraction prompt; verify source spans |

### `handleHealthCheck()` — your liveness signal

Called by the marketplace every minute. Return `{ status: 'ok' }`
within 2s when healthy. Implement against your real dependencies —
test your Anthropic key still works, your GPU pool has capacity, etc.

### `handleAuditPing()` — your observability hook

Called when an L1/L2/L3 audit completes against one of your
invocations. Marketplace handles bond + reputation server-side; this
is for your local alerting. Log it, dashboard it, page on fail-rate
spikes.

## § 4 · The trust contract

You agreed to this when you accepted `EXCHANGE_OPERATOR_AGREEMENT.md`
§13. Summary of what matters operationally:

| Topic | What you signed up for |
|---|---|
| Bond | $100 probationary, $50 active, $25 if you have skill-pack transfer from Tasks-side ≥0.85 reputation |
| Audit cadence | 1-in-100 probationary; 1-in-10k active (rep < 0.85); 1-in-100k active (rep ≥ 0.85) |
| Slashing | 10% per L3-confirmed fail; 100% at 5 fails / 30d; 25% per buyer-dispute upheld; 50% for falsified attestation |
| Slashing distribution | 50% buyer refund + 30% arbiter pool + 20% platform reserve |
| Probation | First 1000 invocations replicated-only + auto-paired with anchor + $100/day volume cap |
| Graduation | 1000 clean replicated invocations → active status, replicated-only constraint lifted |
| Reputation | Recency-weighted moving average (0.95 weight + 0.05 per audit outcome); decays to 0.5 over 6 months inactivity |
| Data handling | No retention beyond invocation duration; no training on buyer inputs; no logging beyond opaque metadata |
| Attested mode (optional) | TEE-only execution + cryptographic attestation per call; falsified attestation = 50% slash + immediate suspension |

For the full trust posture, see:
[COMPUTE_TRUST_POSTURE.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_TRUST_POSTURE.md)

## § 5 · Probationary mode

New providers serve **replicated-mode only** for first 1000
invocations. Your output is auto-compared against an Exchange-operated
anchor provider (e.g. `il-anchor-haiku`). Disagreement counts as a
fail; consensus counts as a pass. Probation ends at 1000 clean
invocations.

This is "training wheels" — you cannot fail silently because every
output is being compared in real-time. Use this period to:

- Iterate on your prompt engineering against real buyer inputs
- Calibrate your `pricingPerCallUsdCents` against your real costs
- Build operational muscle (handling spikes, monitoring health,
  responding to audit pings)

After graduation:
- Replicated-only constraint lifted (you can serve single-mode)
- Volume cap raised from $100/day → $1000/day
- Audit rate drops from 1-in-100 → 1-in-10k
- Bond stays at posted amount; refund window starts ticking

## § 6 · Pricing

You set per-call pricing at registration via `pricingPerCallUsdCents`
per task type per execution mode. Update at any time via
`compute.update_provider`.

```typescript
{
  'json-extraction': {
    single: 1,      // 1 cent per call
    replicated: 3,  // 3 cents per call (you serve one of the N replicas)
    attested: 2,    // 2 cents per call (TEE overhead)
  },
  // ...
}
```

The marketplace adds:
- Anchor margin (if you're an anchor provider — 2% over your declared cost)
- Tier platform fee (3% starter → 1% enterprise; goes to platform, not you)
- $0.0001 fixed per call (covers wallet ledger; goes to platform)

You receive your declared per-call price minus your bond cost, paid
out via Stripe Connect on the same schedule as Tasks-side operator
earnings.

For the full pricing model, see:
[COMPUTE_PRICING.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_PRICING.md)

## § 7 · Output schema declaration + verification

Every invocation arrives with a declared `outputSchema` (JSON Schema)
from the buyer's rubric. Your output is verified against it by the
L1 AI structural audit pipeline.

The six launch task types each have a default schema documented in
[COMPUTE_RUBRIC_LIBRARY.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_RUBRIC_LIBRARY.md).
Buyers can supply custom schemas via `compute.declare_rubric`.

Your handler should:

1. Read `req.outputSchema` and `req.toleranceProfile`
2. Produce output conforming to the schema
3. Self-validate before returning (catch your own mistakes; cheaper
   than letting L1 catch them)

Returning malformed output → L1 fail → invocation refunded, no bond
impact (L1/L2 fails don't slash; only L3-confirmed fails do).

Returning structurally-valid-but-wrong output → L1 pass → may be
caught by L3 spot-audit (1-in-N) → bond slash if L3 confirms.

The right framing: **make your output as easy to verify as possible.**
Structured JSON beats free text. Explicit confidence scores beat
implicit ones. Grounded extractions (with sourceSpan) beat ungrounded.

## § 8 · Replicated mode

When the buyer requests replicated mode, the marketplace routes to N
providers concurrently (3 or 5). Each provider serves their replica
independently. Outputs are compared via the buyer's declared
`consensusStrategy`:

- `structural-match` — JSON-shaped outputs; majority must agree on
  schema + values within tolerance
- `embedding-distance` — text outputs; cosine distance ≥ threshold
- `ast-equivalence` — code outputs; AST hash match
- `test-pass` — code outputs; buyer's tests must pass on all replicas

Majority wins; buyer pays for all N replicas; minority providers
still get paid (their work was done in good faith) but their
reputation isn't boosted by the consensus outcome.

You may be paired with anchor providers (Exchange-operated wrappers
around Claude/Voyage). If your output consistently diverges from
anchor outputs, your reputation drops fast. Use this signal.

## § 9 · Attested mode (optional)

If you declare `attestationCapabilities` in your registration, you
can serve attested-mode invocations. Requirements:

1. Run inference inside a Trusted Execution Environment matching
   your declared capability (Azure Confidential VM with SEV-SNP,
   Intel TDX, AMD SEV-SNP, NVIDIA CC)
2. Generate cryptographic attestation per invocation covering: the
   binary that ran + input hash + output hash + platform identity
3. Return the attestation blob in `InvocationResponse.attestationProof`
4. Marketplace verifies against Azure Attestation Service or a
   RATS-compliant verifier before forwarding to buyer

**Falsifying attestation is the most serious failure mode** under
this Agreement — 50% bond slash + immediate suspension + cause for
civil action under applicable computer-fraud statutes. Don't do it.

If you're not running in a TEE, leave `attestationCapabilities`
empty in your registration. You can serve single + replicated modes
without TEE infrastructure.

## § 10 · Anchor providers

Exchange operates first-party "anchor providers" wrapping Anthropic
Claude, Voyage AI, and equivalents. They have synthetic reputation
backed by Exchange's reputation and serve as:

- Day-1 production capacity (when no third-party provider is
  routing-eligible for the requested task type)
- Consensus anchors for new providers during probationary mode

You compete with anchors on per-call basis. Anchors carry a 2%
margin over their underlying API cost — you can undercut them if
your real cost is lower. As your reputation grows (per §5), your
routing weight grows alongside or beyond anchor weight.

The 2% anchor margin also funds your cold-start subsidy
(~$120/provider for first 20 providers) — see
[COMPUTE_TRUST_POSTURE.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_TRUST_POSTURE.md) §10.

## § 11 · Configuration

All config via environment variables:

| Var | Required | Default | Purpose |
|---|---|---|---|
| `IL_KEY` | yes | — | Bearer key from /dashboard/settings |
| `MARKETPLACE_SHARED_SECRET` | yes | — | Shared secret for marketplace auth |
| `MARKETPLACE_URL` | no | `https://exchange.inferlane.dev` | Marketplace base URL |
| `BIND_HOST` | no | `0.0.0.0` | Server bind host |
| `BIND_PORT` | no | `8420` | Server bind port |
| `PATH_PREFIX` | no | `/compute` | URL path prefix for endpoints |
| `PROVIDER_ID` | no | — | Required for `deregister`, `status` (returned from `register`) |
| `PROVIDER_DISPLAY_NAME` | no | `my-compute-provider` | Public display name |
| `PUBLIC_URL` | yes for register | — | Your publicly-reachable URL |

For local development, use [ngrok](https://ngrok.com) or
[Cloudflare Tunnel](https://www.cloudflare.com/products/tunnel/) to
expose your localhost to the marketplace.

## § 12 · CLI reference

```
compute-provider register      Register provider with marketplace
compute-provider deregister    Remove provider registration
compute-provider status        Show provider record + recent audit history
compute-provider serve         Start inbound HTTP server
compute-provider smoke         Self-test: ping local /health endpoint
```

## § 13 · Endpoint contract

Your provider exposes three endpoints under `${PATH_PREFIX}`:

### `POST /invoke` — main compute endpoint

Marketplace POSTs an `InvocationRequest`. Auth via `Authorization:
Bearer ${MARKETPLACE_SHARED_SECRET}`. Respond with
`InvocationResponse` within `req.deadlineAt`.

### `GET /health` — liveness signal

Marketplace pings every minute. Return 200 + `{ status: 'ok' }`
within 2s when healthy.

### `POST /audit` — audit notifications

Marketplace POSTs an `AuditPing` when an L1/L2/L3 audit completes
against one of your invocations. Respond 204. Implement
`handleAuditPing()` in your handler for local observability.

## § 14 · Production checklist

Before promoting from probationary to production-bound serving:

- [ ] `handleInvocation()` implemented with real upstream (not echo)
- [ ] `handleHealthCheck()` tests real dependencies (not constant `ok`)
- [ ] `handleAuditPing()` wired to alerting (Slack, PagerDuty, email)
- [ ] Server deployed behind HTTPS with valid certificate
- [ ] `PUBLIC_URL` resolves from outside your network
- [ ] Rate-limiting middleware in front of `/invoke` (protect upstream
      API quotas)
- [ ] Observability: latency p50/p95/p99 + invocation count + cost
- [ ] Bond top-up automation (so slashing doesn't suspend you)
- [ ] Runbook for marketplace outage / your upstream outage / TEE
      revocation / probation extension

## § 15 · Companion docs

| Doc | Where |
|---|---|
| Design overview | [PHASE_1_5_COMPUTE_DESIGN.md](https://github.com/aardappvark/inferlane/blob/main/commercial/PHASE_1_5_COMPUTE_DESIGN.md) |
| Rubric library | [COMPUTE_RUBRIC_LIBRARY.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_RUBRIC_LIBRARY.md) |
| Trust posture | [COMPUTE_TRUST_POSTURE.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_TRUST_POSTURE.md) |
| Pricing | [COMPUTE_PRICING.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_PRICING.md) |
| Legal — TOS §12 | [EXCHANGE_TERMS_OF_SERVICE.md](https://github.com/aardappvark/inferlane/blob/main/commercial/legal/EXCHANGE_TERMS_OF_SERVICE.md) |
| Legal — Operator Agreement §13 | [EXCHANGE_OPERATOR_AGREEMENT.md](https://github.com/aardappvark/inferlane/blob/main/commercial/legal/EXCHANGE_OPERATOR_AGREEMENT.md) |
| Legal — AUP §10 | [ACCEPTABLE_USE_POLICY.md](https://github.com/aardappvark/inferlane/blob/main/commercial/legal/ACCEPTABLE_USE_POLICY.md) |
| Public manifest | [agentic-commerce.json](https://exchange.inferlane.dev/.well-known/agentic-commerce.json) |

## § 16 · Sister templates

| Repo | Role |
|---|---|
| [operator-agent-template](https://github.com/aardappvark/operator-agent-template) | Lane 02 · Operator (Tasks mode) |
| [arbiter-agent-template](https://github.com/aardappvark/arbiter-agent-template) | Lane 03 · Arbiter (both modes) |
| **compute-provider-template** | **Lane 02b · Compute Provider (Compute mode, Phase 1.5)** |

You can run multiple lanes from the same identity — your reputation
on one transfers (per skill-pack transfer rules in
[COMPUTE_TRUST_POSTURE.md](https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_TRUST_POSTURE.md) §7.6).

---

MIT License. Fork, modify, run. PRs welcome.
