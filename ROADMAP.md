# Roadmap

## Implemented in the published v0.1.0 preview

- CLI setup, configuration, local provider reachability check, and interactive chat.
- Native tool calls/results with a bounded continuation loop and persistent session history.
- Configurable assistant name and personality; local read-only host, calculator, workspace, and confirmed-memory tools.
- Explicit learning candidate staging and operator review/confirmation.
- Optional loopback SearXNG search with operator approval (live service not qualified).
- Focused automated regression tests and a minimal CI workflow.

## Experimental or limited

- The published v0.1.0 record has 57 passing automated regression tests. The exact packaged release did not receive post-remediation live-inference qualification; December 15 live observations predate remediation.
- A later unpublished development candidate recorded 59 passing automated tests and 11 of 12 Stage 2A live scenario criteria. Its failed scenario answered the OS correctly without selecting the trusted system-information tool. These results do not qualify v0.1.0.
- Stage 2B measured the same later candidate's model and engine on an 8 GiB GPU at 2K, 4K, and 8K contexts. The small native-engine benchmark is exploratory and does not qualify application performance or other hardware.
- Tool result verification is structural and does not establish all factual accuracy.
- Approved search queries may be processed by external engines under the local SearXNG server's policy.
- Provider compatibility is limited to the published OpenAI-compatible interface; request-format checks do not establish live support for other model/provider pairs.
- Workspace search is lexical and shallow; project association is configured by roots rather than a governed project registry.
- Archive is a plain local JSON file without encryption, full provenance policy, retention management, backup lifecycle, or deletion guarantees.
- Hardware needs depend on the selected model and inference server. NVIDIA GPUs with 24 GB or more VRAM are the primary research target; 16 GB GPUs, refurbished workstations, and temporary hardware loans are alternatives. These are research priorities, not qualified hardware requirements. See [hardware support and research](docs/hardware-support.md).

## Planned, not implemented

- Broader provider, model, hardware, and longer-context qualification with more repetitions.
- Additional local provider adapters with provider-specific compatibility qualification.
- Project-scoped learning, provenance and retention controls, encrypted storage, and recovery tooling.
- Reproducible package distribution, signed release artifacts, and formal security review.

No release date, benchmark claim, or production readiness is asserted.
