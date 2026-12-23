# Hardware support and research

LocalAgentOS is distributed as software and does not bundle a model or
inference engine. The selected local model, its quantization, context size,
and inference server determine hardware needs.

## Support priorities

- **Primary research target:** NVIDIA GPUs with 24 GB or more VRAM.
- **Alternative:** NVIDIA GPUs with 16 GB VRAM for smaller models or more
  constrained configurations.
- **Other paths:** refurbished workstations and temporary hardware loans can
  support development and compatibility research without requiring a new
  workstation purchase.

These are research priorities, not minimum requirements or a promise that a
particular model, provider, workload, or operating system is supported. Check
the model and inference-server requirements for the configuration you plan to
run.

## Recorded 8 GB baseline

Stage 2B measured an unpublished development candidate using Qwen3.5-9B
Q4_K_M and llama.cpp 0.3.0-dev on a Ryzen 5 5500 with 49.3 GB RAM and an RTX
2080 SUPER with 8 GiB VRAM. All 34 model layers were offloaded. Eighteen
native-engine generations completed without truncation or failed dispatches.
Two-repeat near-capacity medians were:

| Configured context | Sampled peak VRAM | Generation throughput |
| ---: | ---: | ---: |
| 2,048 | 5,411 MiB | 65.1 tok/s |
| 4,096 | 5,475 MiB | 64.4 tok/s |
| 8,192 | 5,605 MiB | 63.1 tok/s |

This baseline shows that 24 GB is not required for this exact tested model,
engine, and workload. It does not establish capacity or performance for other
models, configurations, or LocalAgentOS application flows. The benchmark used
repetitive synthetic prompts and llama.cpp's native endpoint, so it excludes
LocalAgentOS prompt composition, governance, tool routing, Archive, and CLI
overhead. Two repeats are exploratory measurements, not statistical evidence.
See the [qualification record](qualification.md) for the stream-token
instrumentation caveat and other limits.

## Research goals

Representative systems can help investigate model and provider compatibility,
memory use, larger workloads, and practical local inference. Future hardware
work should record the exact model and quantization, inference-server version,
context settings, observed accelerator placement, memory use, and workload.
Small samples do not establish general performance or model quality.

Temporary access to an NVIDIA workstation with 24 GB or more VRAM is the
highest-priority research support. A 16 GB GPU, refurbished workstation, or
hardware loan would also support comparison work. Results will be reported
with their tested configuration and limitations; hardware support does not
imply endorsement or a guaranteed product outcome.

Users provide their own local inference endpoint. No hardware has been
supplied or endorsed by a sponsor, and no sponsor relationship is implied.
