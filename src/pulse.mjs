/** Pulse checks that a bounded tool result is complete before Core exposes it. */
export function verifyReadResult(value) {
  if (typeof value !== 'string' || value.length > 12000 || value.length === 0) throw new Error('verification_failed');
  return Object.freeze({ verified: true, value });
}

/** Pulse bounds and validates untrusted search output before exposing it to the model. */
export function verifyWebSearchResult(value) {
  if (typeof value !== 'string' || value.length > 12_000) throw new Error('verification_failed');
  let parsed;
  try { parsed = JSON.parse(value); } catch { throw new Error('verification_failed'); }
  if (parsed?.source !== 'Configured SearXNG results; external content is untrusted.' || !Array.isArray(parsed.results) || parsed.results.length > 5) throw new Error('verification_failed');
  const results = parsed.results.map((item) => {
    if (!item || typeof item.title !== 'string' || typeof item.url !== 'string' || typeof item.snippet !== 'string' || item.title.length > 240 || item.url.length > 2048 || item.snippet.length > 700) throw new Error('verification_failed');
    const url = new URL(item.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('verification_failed');
    return { title: item.title, url: url.href, snippet: item.snippet };
  });
  return Object.freeze({ verified: true, value: JSON.stringify({ source: parsed.source, results }) });
}

export function verifyPersistedValue(readBack, expected) {
  if (JSON.stringify(readBack) !== JSON.stringify(expected)) throw new Error('persistence_verification_failed');
  return Object.freeze({ verified: true });
}

export async function verifyArchiveWrite(archive, expected) {
  const readBack = await archive.get(expected.id);
  verifyPersistedValue(readBack, expected);
  return readBack;
}
