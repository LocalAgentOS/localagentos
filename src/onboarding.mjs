import { defaultConfig } from './config.mjs';
import { modelProfilePreset } from './model-profiles.mjs';
import { sanitizeTerminalText, sanitizeTerminalLabel } from './terminal-ui.mjs';

export async function guidedConfiguration({ ask, discovered = [], cwd = process.cwd(), output = process.stdout }) {
  const config = defaultConfig();
  config.assistant.name = (await ask('Assistant name', config.assistant.name)).trim() || config.assistant.name;
  config.assistant.personality = (await ask('Personality', config.assistant.personality)).trim() || config.assistant.personality;

  if (discovered.length) {
    for (const [index, item] of discovered.entries()) {
      const modelText = item.connection.modelIds.length ? `; models: ${item.connection.modelIds.map(sanitizeTerminalLabel).join(', ')}` : '; no model IDs listed';
      output.write(sanitizeTerminalText(`  ${index + 1}. ${sanitizeTerminalLabel(item.label)} (${sanitizeTerminalLabel(item.baseUrl)})${modelText}\n`));
      output.write('     Endpoint responded; model inference and native tool behavior are not yet verified.\n');
    }
  } else {
    output.write('No known local provider answered on its standard loopback endpoint.\n');
  }
  output.write('Supported local provider protocols: llama.cpp, Ollama, LM Studio, or another loopback OpenAI-compatible endpoint.\n');
  const selection = (await ask('Provider number, or custom', discovered.length ? '1' : 'custom')).trim().toLowerCase();
  const choice = /^\d+$/u.test(selection) ? discovered[Number(selection) - 1] : undefined;
  if (choice) {
    config.provider.type = choice.type;
    config.provider.baseUrl = choice.baseUrl;
    config.provider.model = await ask('Model ID', choice.connection.modelIds[0] || config.provider.model);
  } else {
    const type = (await ask('Provider protocol (llama.cpp, ollama, lm-studio, openai-compatible)', 'openai-compatible')).trim() || 'openai-compatible';
    config.provider.type = type;
    config.provider.baseUrl = await ask('Loopback OpenAI-compatible base URL', config.provider.baseUrl);
    config.provider.model = await ask('Model ID', config.provider.model);
  }
  const profile = (await ask('Model compatibility profile (generic or qwen3.5)', config.modelProfile.id)).trim() || 'generic';
  config.modelProfile = modelProfilePreset(profile);
  const context = (await ask('Configured model context window in tokens', String(config.modelProfile.contextTokens))).trim();
  if (context) config.modelProfile.contextTokens = Number(context);
  const workspace = (await ask('Workspace directory (blank to skip)', '')).trim();
  config.workspaceRoots = workspace ? [workspace] : [];
  const searchEnabled = /^(?:y|yes)$/iu.test((await ask('Enable optional SearXNG search? The CLI will ask before every query. (y/N)', 'n')).trim());
  if (searchEnabled) {
    config.webSearch.enabled = true;
    config.webSearch.endpoint = (await ask('Loopback SearXNG base URL', config.webSearch.endpoint)).trim() || config.webSearch.endpoint;
  }
  if (!choice && !discovered.length && !workspace) config.workspaceRoots = [];
  if (cwd && workspace === '.') config.workspaceRoots = [cwd];
  return config;
}
