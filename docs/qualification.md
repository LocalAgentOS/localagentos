# LocalAgentOS qualification record

## Candidate boundaries

Three records must be kept distinct: the December 15 pre-remediation live
observations, the published v0.1.0 Developer Preview, and the later Stage 2A
and Stage 2B development-candidate research.

The [published v0.1.0 release](https://github.com/LocalAgentOS/localagentos/releases/tag/v0.1.0)
is a fixed source snapshot. Its recorded 57 passing automated tests are an
offline regression result. The exact packaged release did not receive
post-remediation live-inference qualification. The December 15 observations
came from an earlier candidate and do not qualify v0.1.0.

Stages 2A and 2B used unpublished development source commit
`c45397882eed2ce1eac6d5926b74ba0b26586b56`. Stage 2A exercised the CLI and
provider flow; Stage 2B measured the same model and engine through llama.cpp's
native completion endpoint. These later results do not change the release
qualification status of v0.1.0.

## Stage 2A: development-candidate live qualification

The candidate used Qwen3.5-9B Q4_K_M through llama.cpp 0.3.0-dev at commit
`d7bd3bfcad3e29c7e49fd26f38c79ee3e9a3fd6b`.

- Automated regression tests: 59 passed.
- Live qualification scenarios: 11 of 12 met their criteria.
- Generation dispatches: 17.
- Sole failed scenario: the model answered “Ubuntu” correctly but did not
  select the trusted system-information tool. The scenario required a tool
  result for grounding, so the answer did not meet its criterion.

These results apply only to the listed development candidate, model, engine,
and scenarios. They do not qualify the packaged v0.1.0 release or establish
broad model compatibility.

## Stage 2B: measured local inference baseline

Stage 2B used the same model and engine on a Ryzen 5 5500 system with 49.3 GB
RAM and an RTX 2080 SUPER with 8 GiB VRAM. Full GPU offload was observed at
34/34 layers. Eighteen generations completed with no failed dispatches or
context truncation.

The table gives two-repeat near-capacity medians. VRAM values are sampled
peaks.

| Configured context | Sampled peak VRAM | Generation throughput |
| ---: | ---: | ---: |
| 2,048 | 5,411 MiB | 65.1 tok/s |
| 4,096 | 5,475 MiB | 64.4 tok/s |
| 8,192 | 5,605 MiB | 63.1 tok/s |

This is a small-sample baseline for this exact model, engine, and hardware. It
does not establish a general hardware minimum or performance for other
models, cards, providers, or LocalAgentOS application flows. The benchmark
used repetitive synthetic prompts and llama.cpp's native endpoint; it
excludes LocalAgentOS prompt composition, governance, tool routing, Archive,
and CLI overhead. Two repeats do not establish stable performance, and
sampled peaks may miss brief VRAM peaks.

### Stream-token instrumentation caveat

The first 2K request completed before an instrumentation assertion stopped the
runner. It was retained and not replayed. Its streamed token-array sum was 68
and its legacy final `tokens_cached` field was 191, while llama.cpp's final
timing fields reported `predicted_n=64` and `cache_n=0`. The corrected summary
uses the final engine timing fields for generated and cached token counts and
preserves the differing legacy fields for audit. The remaining 17 requests
used corrected instrumentation.

## Earlier observations and review scope

The December 15 Qwen3.5-9B/llama.cpp observations and their sanitized README
renderings predate focused remediation. They are historical observations,
not post-remediation qualification of the v0.1.0 package.

A static security, privacy, and publication review covered an earlier
pre-release candidate and required remediation before publication. It was not
a penetration test, security certification, or review of the exact packaged
v0.1.0 release. The reviewer identity and affiliation were not established,
so no independent reviewer claim is made.

The runtime uses in-process authorization checks, not an OS sandbox.
Conversation history and Archive are local plaintext. Workspace sensitive-line
filtering is heuristic; unrecognized data may reach model context, and model
output may repeat it into history. Pulse checks bounded result structure and
Archive read-back, not factual truth or semantic correctness.

As checked on 2026-12-22, GitHub's repository Security page exposed private
vulnerability reporting; maintainer notification delivery was not
independently tested. Apache-2.0 applies to the software source and project
documentation. The trademark does not grant endorsement rights.
