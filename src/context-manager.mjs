import { ContextBudgetError } from './context-budget.mjs';

const MAX_RECENT_TURNS = 2;
const MAX_RELEVANT_OLDER_TURNS = 12;
const MAX_FALLBACK_TURNS = 24;
const STOP_WORDS = new Set(['about', 'after', 'again', 'also', 'and', 'are', 'can', 'could', 'did', 'does', 'for', 'from', 'have', 'help', 'how', 'into', 'just', 'more', 'most', 'please', 'that', 'the', 'then', 'this', 'those', 'through', 'what', 'when', 'where', 'which', 'with', 'would', 'you', 'your']);
const TOOL_TRIM_STEPS = [8192, 4096, 2048, 1024, 512, 256, 128];

export function splitIntoTurns(messages) {
  const turns = [];
  let current;
  for (const message of messages) {
    if (message.role === 'user') {
      if (current) turns.push(current);
      current = [];
    }
    if (current) current.push(message);
    else if (message.role !== 'system') throw new TypeError('Conversation history must begin with a user message.');
  }
  if (current) turns.push(current);
  return turns;
}

function terms(value) {
  return [...new Set((value.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((term) => !STOP_WORDS.has(term)))];
}

function scoreTurn(turn, queryTerms) {
  if (!queryTerms.length) return 0;
  const content = turn.filter((message) => message.role === 'user' || (message.role === 'assistant' && !message.tool_calls))
    .map((message) => message.content).join('\n').toLocaleLowerCase();
  return queryTerms.reduce((score, term) => score + (content.includes(term) ? 1 : 0), 0);
}

function cloneTurn(turn) { return structuredClone(turn); }

function truncateToolResults(turn, maxChars) {
  const marker = '\n[Tool result shortened only in working context; the complete result remains in saved history.]';
  return turn.map((message) => {
    if (message.role !== 'tool' || message.content.length <= maxChars) return message;
    const keep = Math.max(0, maxChars - marker.length);
    return { ...message, content: `${message.content.slice(0, keep)}${marker}` };
  });
}

function conversationPayload(systemMessage, turns) {
  return [{ role: 'system', content: systemMessage }, ...turns.flat()];
}

export async function buildWorkingContext({ systemMessage, transcript, tools, query, config, tokenCounter, inputLimitFactor = 1 }) {
  const runtimeWindow = await tokenCounter.getContextWindow(config.modelProfile.contextTokens);
  const contextWindow = Math.min(runtimeWindow, config.modelProfile.contextTokens);
  const safetyTokens = config.modelProfile.contextSafetyTokens;
  const inputLimit = Math.floor((contextWindow - config.modelProfile.maxOutputTokens - safetyTokens) * inputLimitFactor);
  if (inputLimit < 1) {
    throw new ContextBudgetError({ estimate: { exact: false, inputTokens: 0 }, outputTokens: config.modelProfile.maxOutputTokens, contextTokens: contextWindow, safetyTokens });
  }

  const turns = splitIntoTurns(transcript);
  if (!turns.length) throw new TypeError('Working context requires the current user turn.');
  const currentTurn = turns.at(-1);
  const priorTurns = turns.slice(0, -1);
  const full = conversationPayload(systemMessage, turns);
  const fullCount = await tokenCounter.count({ messages: full, tools, safetyTokens });
  if (fullCount.inputTokens <= inputLimit) {
    return Object.freeze({ messages: full, report: Object.freeze({ ...fullCount, fullInputTokens: fullCount.inputTokens, fullExact: fullCount.exact, contextWindow, inputLimit, totalTurns: turns.length, includedTurns: turns.length, omittedTurns: 0, shortenedToolResults: 0 }) });
  }

  let workingCurrent = cloneTurn(currentTurn);
  let base = conversationPayload(systemMessage, [workingCurrent]);
  let baseCount = await tokenCounter.count({ messages: base, tools, safetyTokens });
  let shortenedToolResults = 0;
  if (baseCount.inputTokens > inputLimit && workingCurrent.some((message) => message.role === 'tool' && message.content.length > TOOL_TRIM_STEPS.at(-1))) {
    for (const maxChars of TOOL_TRIM_STEPS) {
      const shortened = truncateToolResults(workingCurrent, maxChars);
      shortenedToolResults = shortened.filter((message, index) => message.role === 'tool' && message.content !== workingCurrent[index].content).length;
      base = conversationPayload(systemMessage, [shortened]);
      baseCount = await tokenCounter.count({ messages: base, tools, safetyTokens });
      if (baseCount.inputTokens <= inputLimit) { workingCurrent = shortened; break; }
      if (maxChars === TOOL_TRIM_STEPS.at(-1)) workingCurrent = shortened;
    }
  }
  if (baseCount.inputTokens > inputLimit) {
    throw new ContextBudgetError({ estimate: baseCount, outputTokens: config.modelProfile.maxOutputTokens, contextTokens: contextWindow, safetyTokens });
  }

  const queryTerms = terms(query);
  const recent = priorTurns.slice(-MAX_RECENT_TURNS).map((turn, offset) => ({ turn, index: priorTurns.length - Math.min(MAX_RECENT_TURNS, priorTurns.length) + offset, priority: 3 } )).reverse();
  const recentIndices = new Set(recent.map((candidate) => candidate.index));
  const older = priorTurns.map((turn, index) => ({ turn, index, score: scoreTurn(turn, queryTerms) }))
    .filter((candidate) => !recentIndices.has(candidate.index) && candidate.score > 0)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, MAX_RELEVANT_OLDER_TURNS)
    .map((candidate) => ({ ...candidate, priority: 2 }));
  const fallback = priorTurns.map((turn, index) => ({ turn, index, priority: 1 }))
    .filter((candidate) => !recentIndices.has(candidate.index) && !older.some((item) => item.index === candidate.index))
    .reverse().slice(0, MAX_FALLBACK_TURNS);
  const candidates = [...recent, ...older, ...fallback];
  const selected = [];

  for (const candidate of candidates) {
    const proposed = [...selected, candidate];
    const orderedTurns = [...proposed].sort((a, b) => a.index - b.index).map((item) => item.turn);
    const payload = conversationPayload(systemMessage, [...orderedTurns, workingCurrent]);
    const count = await tokenCounter.count({ messages: payload, tools, safetyTokens });
    if (count.inputTokens <= inputLimit) {
      selected.push(candidate);
    }
  }

  const includedPrior = [...selected].sort((a, b) => a.index - b.index).map((item) => item.turn);
  const messages = conversationPayload(systemMessage, [...includedPrior, workingCurrent]);
  const finalCount = await tokenCounter.count({ messages, tools, safetyTokens });
  if (finalCount.inputTokens > inputLimit) {
    throw new ContextBudgetError({ estimate: finalCount, outputTokens: config.modelProfile.maxOutputTokens, contextTokens: contextWindow, safetyTokens });
  }
  return Object.freeze({ messages, report: Object.freeze({ ...finalCount, fullInputTokens: fullCount.inputTokens, fullExact: fullCount.exact, contextWindow, inputLimit, totalTurns: turns.length, includedTurns: includedPrior.length + 1, omittedTurns: priorTurns.length - includedPrior.length, shortenedToolResults }) });
}
