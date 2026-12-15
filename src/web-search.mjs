const MAX_RESPONSE_BYTES = 256 * 1024;

/** Query a configured loopback SearXNG instance. Caller must obtain operator approval first. */
export async function searchSearxng({ endpoint, query, fetchImpl = fetch, timeoutMs = 5000 }) {
  if (typeof query !== 'string' || !query.trim() || query.length > 240) throw new TypeError('invalid_search_query');
  const root = new URL(endpoint);
  if (!['http:', 'https:'].includes(root.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(root.hostname.toLowerCase()) || root.username || root.password || root.search || root.hash) {
    throw new TypeError('search_endpoint_must_be_loopback_without_credentials');
  }
  root.pathname = `${root.pathname.replace(/\/+$/u, '')}/search`;
  root.searchParams.set('format', 'json');
  root.searchParams.set('q', query.trim());
  const response = await fetchImpl(root, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
  if (!response.ok) throw new Error(`search_http_${response.status}`);
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > MAX_RESPONSE_BYTES || !response.body) throw new Error('search_response_unavailable');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) { await reader.cancel(); throw new Error('search_response_too_large'); }
    chunks.push(Buffer.from(value));
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(payload?.results)) throw new Error('search_response_invalid');
  const results = payload.results.slice(0, 5).flatMap((item) => {
    try {
      const url = new URL(item?.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return [];
      return [{
        title: typeof item.title === 'string' ? item.title.slice(0, 240) : 'Untitled result',
        url: url.href.slice(0, 2048),
        snippet: typeof item.content === 'string' ? item.content.slice(0, 700) : '',
      }];
    } catch { return []; }
  });
  return JSON.stringify({ source: 'Configured SearXNG results; external content is untrusted.', results });
}
