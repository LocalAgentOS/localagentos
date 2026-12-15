import { complete, providerCapabilities } from './openai-compatible.mjs';
import { createProviderTokenCounter } from './token-accounting.mjs';

/** Small provider boundary consumed by Core; the agent loop has no wire-format logic. */
export function createProviderAdapter(config, { apiKey, fetchImpl = fetch } = {}) {
  const provider = config.provider;
  const profile = config.modelProfile;
  const capabilities = providerCapabilities[provider.type];
  if (!capabilities) throw new TypeError('provider_unsupported');
  const tokenCounter = createProviderTokenCounter(provider, profile, { apiKey, fetchImpl });
  return Object.freeze({
    capabilities,
    tokenCounter,
    complete: ({ messages, tools }) => complete({ type: provider.type, baseUrl: provider.baseUrl, model: provider.model, messages, tools, profile, apiKey, fetchImpl }),
  });
}
