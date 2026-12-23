# LocalAgentOS v0.1.0 Developer Preview

**Developer Preview · Public source repository**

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

The v0.1.0 release record lists 57 passing automated regression tests. These
are offline checks, not live model qualification. The exact packaged v0.1.0
candidate did not receive post-remediation live-inference qualification. The
December 15 live observations came from an earlier, pre-remediation candidate
and do not qualify this release.

A later development candidate was separately tested in Stage 2A, with 59
automated tests passed and 11 of 12 live scenario criteria met. That result
applies only to the later development candidate, not to this release. See
[`docs/qualification.md`](docs/qualification.md) for candidate-specific
evidence and scope limits.

## Important limits

This is a Developer Preview. The authorization components are trusted
in-process checks, not an operating-system sandbox. Conversation and Archive
files are local plaintext. Workspace secret filtering is heuristic and may
miss sensitive content. Pulse validates bounded structure and read-back, not
semantic truth.

The approved LocalAgentOS banner identifies the project. Apache-2.0
does not grant trademark rights. See
[`docs/third-party-notices.md`](docs/third-party-notices.md) for attribution
and reporting status.

The npm package remains marked `private: true`. Source distribution is through GitHub; npm publication remains disabled.
