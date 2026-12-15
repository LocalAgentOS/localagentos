# LocalAgentOS v0.1.0 Developer Preview

**Release state: prepared for review; not published.**

LocalAgentOS is a local-first command-line runtime for one persistent
assistant. It keeps assistant identity, local conversation history, confirmed
knowledge, and bounded tool policy outside the configured model provider.

## Included

- Interactive CLI with configurable assistant identity and local
  OpenAI-compatible inference.
- Persistent conversation history with bounded recent and relevant context.
- Native tool-call continuation through Core, Sentinel, Nexus, and Pulse.
- Bounded calculator, date/time, system-awareness, workspace-search, and
  confirmed-knowledge capabilities.
- Explicit learning candidate review and operator confirmation.
- Optional loopback SearXNG search, disabled by default and requiring approval
  for each query.
- Apache-2.0 license for the software source and project documentation.

## Qualification

The only live-qualified model/provider pair is Qwen3.5-9B Q4_K_M through
llama.cpp on Linux with Node.js 24. The full live evidence and scope limits are
in [`docs/qualification.md`](docs/qualification.md). Other providers/models,
macOS, Windows, and live SearXNG are not qualified.

## Important limits

This is a Developer Preview. The authorization components are trusted
in-process checks, not an operating-system sandbox. Conversation and Archive
files are local plaintext. Workspace secret filtering is heuristic and may
miss sensitive content. Pulse validates bounded structure and read-back, not
semantic truth.

The publication tree contains no LocalAgentOS identity artwork. Apache-2.0
does not grant trademark rights. See
[`docs/third-party-notices.md`](docs/third-party-notices.md) for attribution
and reporting status.

The npm package remains marked `private: true`. This prepared release does not
announce GitHub publication or authorize npm publication.
