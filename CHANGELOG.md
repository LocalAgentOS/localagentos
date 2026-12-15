# Changelog

## v0.1.0 Developer Preview — prepared, not published

- Initial standalone CLI candidate with configurable assistant identity and local OpenAI-compatible inference.
- Native tool-call continuation, persistent local conversation history, bounded read-only tools, and explicit Archive candidate review.
- Automatic bounded working context with exact llama.cpp prompt tokenization, recent/relevant verbatim turn selection, and full transcript preservation.
- Confirmed Archive retrieval in context, paired tool-result handling, and bounded retry after provider-reported context overflow.
- Generic default and opt-in Qwen3.5 model profiles with provider-specific request translation and provider-owned token accounting.
- Atomic `localagent model set` flow that preserves assistant identity and stored user data.
- Persistent-history awareness, optional explicitly approved loopback SearXNG search, improved provider identity, clean terminal wordmark, and storage-volume fallback.
- Apache-2.0 license metadata and license text prepared for the software source and documentation. Branding remains separately restricted pending approved terms.
- No model artifacts, hosted service, GUI, or model download included.

See [RELEASE_NOTES-v0.1.0.md](RELEASE_NOTES-v0.1.0.md) for the preview summary and qualification boundaries.
