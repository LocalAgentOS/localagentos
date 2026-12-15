import packageInfo from '../package.json' with { type: 'json' };

const palette = Object.freeze({
  navy: [7, 20, 38], cyan: [0, 229, 255], blue: [58, 126, 255], white: [239, 246, 255],
  green: [65, 214, 138], amber: [246, 190, 70], red: [255, 91, 105], muted: [145, 160, 180],
});

function colorEnabled(env, isTTY) {
  return isTTY && env.NO_COLOR === undefined && env.TERM !== 'dumb';
}

function paint(value, colorName, enabled, background = false) {
  if (!enabled) return value;
  const [r, g, b] = palette[colorName];
  const style = background
    ? `\u001b[48;2;${palette.navy.join(';')}m\u001b[38;2;${r};${g};${b}m`
    : `\u001b[38;2;${r};${g};${b}m`;
  return `${style}${value}\u001b[0m`;
}

function wrap(value, width) {
  const words = String(value).split(/\s+/u);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (word.length > width) {
      if (line) lines.push(line);
      line = '';
      for (let offset = 0; offset < word.length; offset += width) lines.push(word.slice(offset, offset + width));
      continue;
    }
    if (line && line.length + word.length + 1 > width) { lines.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export function sanitizeTerminalText(value) {
  return String(value)
    .replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001b\\))/gu, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '');
}

export function sanitizeTerminalLabel(value) {
  return sanitizeTerminalText(value).replace(/[\r\n\u2028\u2029]+/gu, ' ↵ ');
}

export function renderStartupScreen({ assistantName, providerType, model, connection, memory, columns = 80, isTTY = false, env = process.env }) {
  const colors = colorEnabled(env, isTTY);
  const width = Math.max(12, Math.min(100, Number.isInteger(columns) ? columns : 80));
  const inner = width;
  const statusText = connection.status === 'reachable' ? '/v1/models responded' : 'unavailable';
  const statusColor = connection.status === 'reachable' ? 'green' : 'red';
  const memoryText = !memory.available
    ? 'unavailable'
    : memory.state === 'empty'
      ? 'available; no saved entries'
      : `${memory.confirmed} confirmed, ${memory.pending} pending`;
  const rows = [];
  const add = (text, tone = 'white') => { for (const line of wrap(sanitizeTerminalText(text), inner)) rows.push({ text: line, tone }); };
  rows.push({ text: 'LocalAgent', suffix: 'OS', tone: 'white' });
  add(`v${packageInfo.version} Developer Preview`, 'muted');
  rows.push({ text: '' });
  add('Your hardware. Your intelligence. Your control.', 'cyan');
  rows.push({ text: '' });
  add(`Assistant      ${sanitizeTerminalLabel(assistantName)}`, 'white');
  add(`Provider       configured ${sanitizeTerminalLabel(providerType)}${connection.detectedProvider ? ` · detected ${sanitizeTerminalLabel(connection.detectedProvider)}` : ''}`, 'blue');
  add(`Model          configured ${sanitizeTerminalLabel(model)}`, 'white');
  if (connection.reportedModelIdentity) add(`               server reports ${sanitizeTerminalLabel(connection.reportedModelIdentity)}`, 'muted');
  if (connection.configuredModelListed) add('               configured ID listed by endpoint', 'muted');
  add(`Connection     ${statusText}`, statusColor);
  add('Inference      not tested this session', 'amber');
  add(`Memory         ${memoryText}`, memory.available ? (memory.pending > 0 ? 'amber' : 'green') : 'red');
  rows.push({ text: '' });
  add('Augment, not replace.', 'muted');
  rows.push({ text: '' });
  add('/help · Commands    /quit · Exit', 'muted');
  const rendered = rows.flatMap(({ text, suffix, tone = 'white' }) => {
    if (!suffix) return wrap(text, width).map((line) => paint(line, tone, colors));
    const joined = `${text}${suffix}`;
    return wrap(joined, width).map((line) => {
      if (line === joined) return `${paint(text, 'white', colors)}${paint(suffix, 'cyan', colors)}`;
      return paint(line, 'white', colors);
    });
  });
  return rendered.join('\n');
}

export function colorizeStatus(value, tone, { isTTY = false, env = process.env } = {}) {
  return paint(value, tone, colorEnabled(env, isTTY));
}
