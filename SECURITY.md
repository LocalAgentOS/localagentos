# Security policy

## Reporting status

The repository is currently private and no external vulnerability-reporting
channel is enabled. After the repository becomes public, maintainers intend to
enable [GitHub private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)
and verify that reports reach a monitored maintainer. GitHub documents this
feature for public repositories; it is not enabled by this file or by
repository creation. Until it is enabled and verified, no private reporting
route is published. Do not put sensitive details in public issues or
discussions. This document does not provide a security contact address.

This document describes the shipped preview's security behavior and
limitations. It is not a penetration test or security certification.

## Implemented protections

- Provider and optional SearXNG endpoints are restricted to loopback. Provider
  response bodies, tool proposals, tool counts, results, search responses,
  workspace traversal, history, and Archive records have explicit bounds.
- Sentinel applies deterministic per-capability argument and approval rules.
  Workspace searches and web queries require operator approval. Archive writes
  require explicit CLI action and confirmation.
- Nexus snapshots the registry at composition and revalidates one-use grants
  against the exact registered function and arguments immediately before
  dispatch. Archive operations use fixed methods; no arbitrary handler is
  accepted.
- Workspace search requires configured roots; rejects broad home/system
  roots, skips hidden and common sensitive paths, uses no-follow file opens
  where supported, rejects hard links and identity changes, and omits lines
  matching recognizable credential patterns.
- Configuration rejects unsupported fields, caps and deduplicates workspace
  roots, and configuration display redacts labeled credential values.
- Terminal output passes through control-sequence sanitization. A data-directory
  lock prevents two CLI chat sessions from writing concurrently.

These checks are trusted in-process controls, not operating-system privilege
separation or a sandbox. They cannot protect against malicious code already
running as the same user. Secret-pattern filtering is heuristic and cannot
identify every secret. After an approved workspace search, admitted result
lines enter local model context for that turn. Raw workspace tool results are
replaced with neutral placeholders in durable conversation history. A
model-generated answer could still repeat sensitive information that the
filters did not recognize; such text may then be saved in conversation
history.

## Data and limitations

- Inference is local to a loopback provider endpoint. If configured, provider
  credentials are read from `LOCALAGENT_API_KEY` and are not sent to search.
- History and Archive are plaintext local JSON. Owner-only permissions and
  atomic replacement reduce exposure and partial writes, but files are not
  encrypted. The application does not promise crash durability, multi-user
  isolation, tamper evidence, backups, retention, or deletion guarantees.
- A session lock coordinates supported CLI chat processes that share the same
  data directory. Direct external edits and other programs are outside this
  guarantee.
- Pulse checks bounded result structure and Archive read-back. It does not
  verify factual truth, relevance, or whether a source supports model prose.
- The only live-qualified model/provider pair is Qwen3.5-9B through llama.cpp.
  Other provider/model combinations are intended compatibility, not qualified
  support.
- No arbitrary shell, generic file write, system-control tool, cloud inference
  endpoint, or automatic conversational learning is included.

Do not use this preview for high-risk operations or treat local policy checks
as security certification.
