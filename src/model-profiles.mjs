const PRESETS = Object.freeze({
  generic: Object.freeze({
    id: 'generic', contextTokens: 8192, contextSafetyTokens: 512, maxOutputTokens: 1536,
    sampling: Object.freeze({ temperature: 0.7, topP: 0.8 }), thinking: null, toolCalling: true,
  }),
  'qwen3.5': Object.freeze({
    id: 'qwen3.5', contextTokens: 8192, contextSafetyTokens: 512, maxOutputTokens: 1536,
    sampling: Object.freeze({ temperature: 0.7, topP: 0.8, presencePenalty: 1.5, repeatPenalty: 1.0 }), thinking: false, toolCalling: true,
  }),
});

export function modelProfilePreset(id = 'generic') {
  const preset = PRESETS[id];
  if (!preset) throw new TypeError(`Unknown model profile '${id}'. Choose generic or qwen3.5.`);
  return structuredClone(preset);
}

export function knownModelProfiles() { return Object.keys(PRESETS); }
