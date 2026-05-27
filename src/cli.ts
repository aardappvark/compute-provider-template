#!/usr/bin/env node
/**
 * CLI for the compute provider template.
 *
 * Commands:
 *   register      Register this provider with the marketplace
 *   deregister    Remove this provider's registration
 *   status        Show current provider record (reputation, bond, audit history)
 *   serve         Start the inbound HTTP server
 *   smoke         Self-test: invoke your own /invoke endpoint locally
 *
 * Configuration is loaded from environment variables (see .env.example
 * for the full list) with sensible defaults for local development.
 */

import { MarketplaceApi } from './api.js';
import { startServer } from './server.js';
import type { ProviderConfig } from './types.js';

function loadConfig(): ProviderConfig & { marketplaceSharedSecret: string } {
  const ilKey = process.env.IL_KEY;
  if (!ilKey) {
    console.error('IL_KEY env var required. Provision at /dashboard/settings.');
    process.exit(1);
  }
  return {
    ilKey,
    marketplaceUrl:
      process.env.MARKETPLACE_URL ?? 'https://exchange.inferlane.dev',
    bindHost: process.env.BIND_HOST ?? '0.0.0.0',
    bindPort: parseInt(process.env.BIND_PORT ?? '8420', 10),
    pathPrefix: process.env.PATH_PREFIX ?? '/compute',
    providerId: process.env.PROVIDER_ID,
    marketplaceSharedSecret:
      process.env.MARKETPLACE_SHARED_SECRET ??
      'dev-secret-replace-in-production',
  };
}

async function main() {
  const [, , cmd, ...args] = process.argv;
  const config = loadConfig();
  const api = new MarketplaceApi(config.marketplaceUrl, config.ilKey);

  switch (cmd) {
    case 'register':
      await register(api, config);
      break;
    case 'deregister':
      await deregister(api, config);
      break;
    case 'status':
      await status(api, config);
      break;
    case 'serve':
      startServer({ config, marketplaceSharedSecret: config.marketplaceSharedSecret });
      // Keep process alive
      await new Promise(() => {});
      break;
    case 'smoke':
      await smoke(config);
      break;
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;
    default:
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      process.exit(1);
  }
}

async function register(api: MarketplaceApi, config: ProviderConfig) {
  const publicUrl =
    process.env.PUBLIC_URL ?? `http://${config.bindHost}:${config.bindPort}`;
  const prefix = config.pathPrefix.replace(/\/$/, '');

  const result = await api.registerProvider({
    displayName: process.env.PROVIDER_DISPLAY_NAME ?? 'my-compute-provider',
    endpoints: {
      'json-extraction': `${publicUrl}${prefix}/invoke`,
      // Add other task types your provider supports:
      // 'embedding':    `${publicUrl}${prefix}/invoke`,
      // 'classification': `${publicUrl}${prefix}/invoke`,
    },
    supportedTaskTypes: ['json-extraction'],
    pricingPerCallUsdCents: {
      'json-extraction': { single: 1, replicated: 3 },
    },
    attestationCapabilities: [],
    healthCheckUrl: `${publicUrl}${prefix}/health`,
  });
  console.log('Provider registered:');
  console.log(JSON.stringify(result, null, 2));
  console.log('');
  console.log(`Set PROVIDER_ID=${result.id} in your env for subsequent commands.`);
}

async function deregister(api: MarketplaceApi, config: ProviderConfig) {
  if (!config.providerId) {
    console.error('PROVIDER_ID env var required.');
    process.exit(1);
  }
  const result = await api.deregisterProvider(config.providerId);
  console.log(`Deregistered. Bond will be returned after 30-day cooling-off window.`);
  console.log(JSON.stringify(result, null, 2));
}

async function status(api: MarketplaceApi, config: ProviderConfig) {
  if (!config.providerId) {
    console.error('PROVIDER_ID env var required.');
    process.exit(1);
  }
  const provider = await api.getProvider(config.providerId);
  console.log('Provider:');
  console.log(JSON.stringify(provider, null, 2));
  console.log('');
  const audits = await api.auditHistory(config.providerId, 10);
  console.log('Recent audits:');
  console.log(JSON.stringify(audits, null, 2));
}

async function smoke(config: ProviderConfig) {
  const url = `http://${config.bindHost}:${config.bindPort}${config.pathPrefix}/health`;
  console.log(`GET ${url}`);
  const res = await fetch(url);
  console.log(`→ ${res.status} ${res.statusText}`);
  console.log(await res.text());
}

function printHelp() {
  console.log(`
@inferlane/compute-provider-template

Commands:
  compute-provider register      Register provider with marketplace
  compute-provider deregister    Remove provider registration
  compute-provider status        Show provider record + recent audit history
  compute-provider serve         Start inbound HTTP server
  compute-provider smoke         Self-test: ping local /health endpoint

Required env vars:
  IL_KEY                         Bearer key from /dashboard/settings
  MARKETPLACE_SHARED_SECRET      Shared secret for marketplace auth (rotated quarterly)

Optional env vars:
  MARKETPLACE_URL                Default: https://exchange.inferlane.dev
  BIND_HOST                      Default: 0.0.0.0
  BIND_PORT                      Default: 8420
  PATH_PREFIX                    Default: /compute
  PROVIDER_ID                    Required for deregister / status (returned from register)
  PROVIDER_DISPLAY_NAME          Default: my-compute-provider
  PUBLIC_URL                     Required for register (your provider's public URL)

Docs:
  https://exchange.inferlane.dev/docs/compute
  https://github.com/aardappvark/inferlane/blob/main/commercial/PHASE_1_5_COMPUTE_DESIGN.md
  https://github.com/aardappvark/inferlane/blob/main/commercial/COMPUTE_TRUST_POSTURE.md
`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
