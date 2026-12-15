# v0.1.0 Developer Preview qualification record

## Scope and environment

This record distinguishes the synthetic regression suite from live inference.
Qualification was performed on Linux with Node.js 24.19.0. macOS and Windows
remain untested. No package upload or public publication occurred during qualification.

On 2026-12-15, the post-remediation candidate was live-qualified using the
dedicated loopback llama.cpp endpoint `http://127.0.0.1:18084/v1`. The server
reported the configured alias `local-model`, Qwen3.5-9B Q4_K_M (9,197,093,888
parameters; Q4_K - Medium), and an 8,192-token context. These observations
identify the model served by this endpoint; they do not establish its origin
or provenance. The operator confirmed the private production service was
stopped before this qualification. No operator assistant data was accessed.

Configuration, Archive, conversation history, and the approved workspace were
created under a disposable `/tmp` directory with owner-only permissions. The
workspace contained only synthetic notes, including one synthetic
credential-bearing line used to exercise withholding. The run made no cloud
requests and downloaded no models. The endpoint and model were not changed.

## Live qualification results

All results below came from genuine LocalAgentOS CLI and provider execution
against the endpoint above, except where explicitly identified as a direct
read of the disposable workspace result or persisted local history.

| Capability | Observed result |
|---|---|
| Natural conversation | A fresh greeting received a coherent answer describing the assistant's available bounded capabilities. |
| Exact llama.cpp token accounting | For the same synthetic prompt, `/apply-template` plus `/tokenize` counted 39 input tokens; llama.cpp reported 39 prompt tokens for the completion. The request returned a 15-token completion. The accounting method was `llama.cpp_apply_template_tokenize`, marked exact. |
| Calculator execution | The model proposed `calculate` for `37 * 19`; LocalAgentOS returned `703`, and the model completed the answer correctly. |
| System awareness | Asked for the operating-system name using current system information, the assistant answered `Ubuntu`. A broader question asking for OS and runtime configuration did not return in the initial observation window; that client was interrupted without committing the incomplete turn. The narrower OS check succeeded. |
| Explicit learning and confirmation | `/learn` staged a synthetic meeting-day fact, `/review` showed it pending, and `/confirm` made it confirmed knowledge. No automatic learning was exercised. |
| Recall after restart | After closing and starting a new CLI process, startup reported one confirmed memory. A fresh inference recalled that the synthetic meeting was on Thursday. |
| Approved workspace retrieval | The CLI displayed the canonical synthetic workspace root and exact query `violet harbor`, then waited for approval. After the operator approved, inference summarized the ordinary matching note from `approved-notes.md`. |
| Credential-line withholding | The live search returned the ordinary note but not the matching synthetic credential-bearing line. A direct read-only invocation of the same registered search against the same disposable workspace reported `omittedResults: 1`; the serialized result contained no credential marker. The credential value is intentionally excluded from this record. |
| Durable history placeholder | Persisted history contains `Workspace result omitted from durable history.` for the workspace tool result. The raw workspace result and synthetic credential-bearing line are absent. The calculator's paired tool call and result remained in history. |
| Conversation continuation after tools | The calculator result was followed by a correct natural-language completion. The approved workspace search likewise returned a natural-language completion after its tool execution. Persisted tool-call IDs and results were paired. |

The endpoint's `/v1/models` and `/props` responses also confirmed that the
configured alias was listed, the server identified itself as llama.cpp, the
reported model was Qwen3.5-9B Q4_K_M, and `n_ctx` was 8192. These checks alone
are not treated as inference qualification; the successful completions above
provide the live inference evidence.

## Automated checks

The candidate's synthetic test suite and source syntax check were rerun after
the live qualification documentation update:

- `npm test`: 57 tests passed, 0 failed.
- `npm run check`: passed.

Fixtures cover workspace containment and filtering, synthetic credential
formats, response bounds, provider auxiliary endpoints and exact token
accounting, tool-call validation and pairing, Archive/history validation,
storage locking, and terminal sanitization. Fixtures do not prove model
behavior or comprehensive secret detection.

## Provider compatibility and limits

Qwen3.5-9B through llama.cpp is the only live-qualified model/provider pair.
The `generic` profile and other OpenAI-compatible endpoints have request-format
fixture coverage only. The workspace filters are heuristic: unrecognized
formats, split values, or secrets without recognizable indicators may pass.
Model-generated text can repeat any sensitive content that reaches its
context. Operators should restrict approved roots and treat model context and
history as sensitive.

Other known limits remain: Sentinel, Nexus, tools, and storage checks run in
one trusted Node.js process rather than an OS sandbox; conversation history
and Archive are local plaintext; atomic replacement does not guarantee
power-loss durability; Pulse checks bounded structure and Archive read-back,
not semantic truth. Live SearXNG behavior, macOS, Windows, other providers, and
other models were not qualified. The operator has authorized Apache-2.0 for
the software source and documentation. The project uses LocalAgentOS as its
identity and names no legal entity or individual copyright holder. The qualification candidate excluded branding and non-code artwork; the approved standalone monogram was added subsequently. GitHub private vulnerability reporting is now enabled. Conduct-reporting arrangements and verification of report delivery remain pending.
