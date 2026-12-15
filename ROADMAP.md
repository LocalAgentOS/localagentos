# Roadmap

## Implemented in this candidate

- CLI setup, config inspection, local provider reachability check, and interactive chat.
- Native tool calls/results with a bounded continuation loop and persistent session history.
- Configurable assistant name and personality; local read-only host, calculator, workspace, and confirmed-memory tools.
- Explicit learning candidate staging and operator review/confirmation.
- Fixed two-step read-only Forge workspace overview.
- Optional loopback SearXNG search with exact-query terminal approval and bounded result validation (synthetic response qualified; live service not yet verified).
- Server-reported llama.cpp identity where available, a clean wordmark, persistent-history awareness, and storage-volume fallback when workspace roots are unavailable.
- Focused automated tests and a minimal CI workflow.

## Experimental or limited

- Tool result verification is structural and does not establish all factual accuracy.
- Search integration has not been tested against a live SearXNG instance; approved queries may be processed by external engines under that server's policy.
- Provider identity beyond the supported llama.cpp `/props` fingerprint may be unavailable. Configured aliases and model-list IDs are not proof of underlying model identity.
- Installed physical RAM is not available from the current portable probe on all platforms; unknown is reported rather than inferred.
- Provider compatibility is limited to OpenAI-style chat completions with native function tools.
- Workspace search is lexical and shallow; project association is configured by roots rather than a governed project registry.
- Forge is only a fixed workspace overview, not a general workflow engine.
- Archive is a plain local JSON file without encryption, full provenance policy, retention management, backup lifecycle, or deletion guarantees.

## Planned, not implemented

- Additional provider adapters and model/server compatibility qualification beyond the current OpenAI-compatible interface.
- Additional local provider adapters with provider-specific compatibility qualification.
- Project-scoped learning, provenance and retention controls, encrypted storage, and recovery tooling.
- Reproducible package distribution, signed release artifacts, and formal security review.

No release date, benchmark claim, or production readiness is asserted.
