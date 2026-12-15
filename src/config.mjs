import { homedir } from 'node:os';
import { join } from 'node:path';
import { resolve, parse, basename } from 'node:path';
import { modelProfilePreset, knownModelProfiles } from './model-profiles.mjs';

export const paths = (env = process.env) => {
  const home = env.HOME || homedir();
  return Object.freeze({
    configDir: env.LOCALAGENT_CONFIG_HOME || join(home, '.config', 'localagent'),
    dataDir: env.LOCALAGENT_DATA_HOME || join(home, '.local', 'share', 'localagent'),
    configFile: join(env.LOCALAGENT_CONFIG_HOME || join(home, '.config', 'localagent'), 'config.json'),
    historyFile: join(env.LOCALAGENT_DATA_HOME || join(home, '.local', 'share', 'localagent'), 'history.json'),
    archiveFile: join(env.LOCALAGENT_DATA_HOME || join(home, '.local', 'share', 'localagent'), 'archive.json'),
  });
};

export const defaultConfig = () => ({
  assistant: { name: 'Atlas', personality: 'clear, thoughtful, and concise' },
  provider: { type: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'local-model' },
  modelProfile: modelProfilePreset('generic'),
  webSearch: { enabled: false, endpoint: 'http://127.0.0.1:8888' },
  workspaceRoots: [],
  limits: { maxToolRounds: 6 },
});

export function validateConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Configuration must be a JSON object.');
  const config = structuredClone(value);
  exactConfigKeys(config, ['assistant', 'provider', 'modelProfile', 'webSearch', 'workspaceRoots', 'limits']);
  if (!config.assistant || typeof config.assistant.name !== 'string' || !config.assistant.name.trim() || config.assistant.name.length > 48) throw new TypeError('assistant.name must be a non-empty name of at most 48 characters.');
  exactConfigKeys(config.assistant, ['name', 'personality']);
  if (typeof config.assistant.personality !== 'string' || config.assistant.personality.length > 240) throw new TypeError('assistant.personality must be text of at most 240 characters.');
  if (!config.provider || typeof config.provider.baseUrl !== 'string' || !/^https?:\/\//u.test(config.provider.baseUrl)) throw new TypeError('provider.baseUrl must be an HTTP(S) URL.');
  exactConfigKeys(config.provider, ['type', 'baseUrl', 'model', 'contextTokens', 'contextSafetyTokens', 'maxOutputTokens', 'thinking']);
  const endpoint = new URL(config.provider.baseUrl);
  if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') throw new TypeError('provider.baseUrl must use HTTP(S).');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname.toLowerCase())) throw new TypeError('provider.baseUrl must point to a loopback host; cloud and network inference are disabled.');
  if (endpoint.search || endpoint.hash) throw new TypeError('provider.baseUrl must not contain query or fragment data.');
  if (endpoint.username || endpoint.password) throw new TypeError('Do not put credentials in provider.baseUrl; use LOCALAGENT_API_KEY.');
  if (config.provider.type === undefined) config.provider.type = 'openai-compatible';
  if (!['llama.cpp', 'ollama', 'lm-studio', 'openai-compatible'].includes(config.provider.type)) throw new TypeError('provider.type must be llama.cpp, ollama, lm-studio, or openai-compatible.');
  if (typeof config.provider.model !== 'string' || config.provider.model.length > 128) throw new TypeError('provider.model must be a short string.');
  if (config.modelProfile === undefined) {
    const legacy = config.provider;
    config.modelProfile = { ...modelProfilePreset('generic'), ...(Number.isInteger(legacy.contextTokens) ? { contextTokens: legacy.contextTokens } : {}), ...(Number.isInteger(legacy.contextSafetyTokens) ? { contextSafetyTokens: legacy.contextSafetyTokens } : {}), ...(Number.isInteger(legacy.maxOutputTokens) ? { maxOutputTokens: legacy.maxOutputTokens } : {}), ...(typeof legacy.thinking === 'boolean' ? { thinking: legacy.thinking } : {}) };
  } else if (typeof config.modelProfile === 'string') config.modelProfile = modelProfilePreset(config.modelProfile);
  else {
    const supplied = config.modelProfile;
    if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) throw new TypeError('modelProfile must be a profile name or object.');
    const base = modelProfilePreset(supplied.id ?? 'generic');
    config.modelProfile = { ...base, ...supplied, sampling: { ...base.sampling, ...(supplied.sampling ?? {}) } };
  }
  const profile = config.modelProfile;
  exactConfigKeys(profile, ['id', 'contextTokens', 'contextSafetyTokens', 'maxOutputTokens', 'thinking', 'toolCalling', 'sampling']);
  exactConfigKeys(profile.sampling, ['temperature', 'topP', 'presencePenalty', 'frequencyPenalty', 'repeatPenalty', 'topK', 'minP', 'seed']);
  if (!knownModelProfiles().includes(profile.id)) throw new TypeError(`modelProfile.id must be one of: ${knownModelProfiles().join(', ')}.`);
  if (!Number.isInteger(profile.contextTokens) || profile.contextTokens < 2048 || profile.contextTokens > 1_000_000) throw new TypeError('modelProfile.contextTokens must be between 2048 and 1000000.');
  if (!Number.isInteger(profile.contextSafetyTokens) || profile.contextSafetyTokens < 128 || profile.contextSafetyTokens > 4096) throw new TypeError('modelProfile.contextSafetyTokens must be between 128 and 4096.');
  if (!Number.isInteger(profile.maxOutputTokens) || profile.maxOutputTokens < 128 || profile.maxOutputTokens > 32768 || profile.maxOutputTokens + profile.contextSafetyTokens >= profile.contextTokens) throw new TypeError('modelProfile.maxOutputTokens must fit within the configured context after its safety reserve.');
  if (profile.thinking !== null && typeof profile.thinking !== 'boolean') throw new TypeError('modelProfile.thinking must be true, false, or null for provider default.');
  if (typeof profile.toolCalling !== 'boolean' || !profile.sampling || typeof profile.sampling !== 'object' || Array.isArray(profile.sampling)) throw new TypeError('modelProfile must include sampling settings and toolCalling.');
  const samplingRules = { temperature: [0, 2], topP: [0, 1], presencePenalty: [-2, 2], frequencyPenalty: [-2, 2], repeatPenalty: [0.1, 2], minP: [0, 1] };
  for (const [key, value] of Object.entries(profile.sampling)) {
    if (key === 'topK' || key === 'seed') {
      if (!Number.isInteger(value) || value < 0) throw new TypeError(`modelProfile.sampling.${key} must be a non-negative integer.`);
      continue;
    }
    const bounds = samplingRules[key];
    if (!bounds || typeof value !== 'number' || !Number.isFinite(value) || value < bounds[0] || value > bounds[1]) throw new TypeError(`modelProfile.sampling.${key} is unsupported or out of range.`);
  }
  delete config.provider.contextTokens;
  delete config.provider.contextSafetyTokens;
  delete config.provider.maxOutputTokens;
  delete config.provider.thinking;
  if (config.webSearch === undefined) config.webSearch = { enabled: false, endpoint: 'http://127.0.0.1:8888' };
  if (!config.webSearch || typeof config.webSearch.enabled !== 'boolean' || typeof config.webSearch.endpoint !== 'string') throw new TypeError('webSearch must include enabled (boolean) and endpoint (URL).');
  exactConfigKeys(config.webSearch, ['enabled', 'endpoint']);
  const searchEndpoint = new URL(config.webSearch.endpoint);
  if (!['http:', 'https:'].includes(searchEndpoint.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(searchEndpoint.hostname.toLowerCase()) || searchEndpoint.username || searchEndpoint.password || searchEndpoint.search || searchEndpoint.hash) throw new TypeError('webSearch.endpoint must be a loopback SearXNG base URL without credentials, query, or fragment.');
  if (!Array.isArray(config.workspaceRoots) || config.workspaceRoots.length > 4 || config.workspaceRoots.some((root) => typeof root !== 'string' || !root.trim() || root.length > 1024)) throw new TypeError('workspaceRoots must contain at most four non-empty paths of at most 1024 characters.');
  config.workspaceRoots = [...new Set(config.workspaceRoots.map((root) => resolve(root)))];
  const broadRoots = new Set([parse(resolve('/')).root, resolve(homedir()), resolve('/home'), resolve('/Users'), resolve('/tmp'), resolve('/var')]);
  const broadNames = new Set(['projects', 'documents', 'downloads', 'desktop', 'workspace', 'workspaces', 'code', 'src']);
  if (config.workspaceRoots.some((root) => broadRoots.has(root) || broadNames.has(basename(root).toLocaleLowerCase()))) throw new TypeError('Workspace roots must identify a specific project directory, not a home, common workspace container, or system-wide directory.');
  if (!config.limits || !Number.isInteger(config.limits.maxToolRounds) || config.limits.maxToolRounds < 1 || config.limits.maxToolRounds > 8) throw new TypeError('limits.maxToolRounds must be between 1 and 8.');
  exactConfigKeys(config.limits, ['maxToolRounds']);
  return config;
}

function exactConfigKeys(object, allowed) {
  if (!object || typeof object !== 'object' || Array.isArray(object) || Object.keys(object).some((key) => !allowed.includes(key))) throw new TypeError('Configuration contains unsupported fields. Remove unknown fields and credentials.');
}
