<p align="center">
  <strong>v0.1.0 Developer Preview</strong> · local-first CLI · one live-qualified model/provider pair
</p>

Your hardware. Your intelligence. Your control.

A local-first runtime for one persistent assistant with bounded, governed tools.

Augment, not replace.

LocalAgentOS is a local-first CLI runtime for one persistent assistant. Assistant identity, conversation history, confirmed knowledge, capability policy, and workflow orchestration live outside the model provider. The preview connects these pieces to a loopback OpenAI-compatible inference endpoint and a small set of bounded tools.

**Project identity:** LocalAgentOS (`LocalAgentOS/localagentos`). This project name does not identify a legal entity or assert a copyright owner.

The operator has authorized the software source and documentation under Apache-2.0; see [LICENSE](LICENSE) and [third-party notices](docs/third-party-notices.md). This publication tree contains no logos, banners, social-preview artwork, or other identity images. Apache-2.0 does not grant trademark rights. This v0.1.0 Developer Preview is prepared for the private project repository; no npm publication or public release is included.

## Why LocalAgentOS

A useful local assistant needs more than a model endpoint. It needs a configurable identity, continuity across sessions, relevant knowledge, tools with visible authorization, and honest limits. LocalAgentOS keeps these parts outside model weights. The configured local inference server receives each bounded request; history and Archive data remain in local files.

## What is included

- Interactive terminal chat with configurable assistant name and personality.
- Persistent conversation history with a bounded working context; complete stored history is retained.
- Configurable model profiles behind a generic provider interface; Qwen3.5-9B through llama.cpp is the only live-qualified pair.
- Native tool proposals routed through Core, Sentinel, Nexus, and Pulse.
- Low-risk calculator, clock, status, and host-information reads; operator-approved workspace searches; query-scoped confirmed Archive reads.
- Explicit learning review: candidates stay pending until the operator confirms them.
- Optional loopback SearXNG search, disabled by default and approved query by query.
- CLI-only operation; no graphical desktop or model artifacts are bundled.

Provider discovery recognizes local llama.cpp, Ollama, and LM Studio endpoints that expose the expected OpenAI-compatible model listing. The adapter also accepts another loopback OpenAI-compatible endpoint. Discovery verifies endpoint response only. **The only live model/provider pair qualified for this candidate is Qwen3.5-9B through llama.cpp.** Other combinations have deterministic request-format tests, not live model qualification. See the [provider compatibility matrix](#provider-compatibility) and [qualification record](docs/qualification.md).

## Architecture

The assistant's identity and durable state sit outside the model adapter. A response may propose a tool call; Sentinel checks a deterministic capability policy, Nexus consumes the one-use grant and dispatches the frozen registry implementation, and Pulse applies bounded structural or read-back checks. Workspace and web searches require separate operator approval. Archive writes require explicit review and confirmation.

These are trusted in-process checks. They are not operating-system isolation, a sandbox, or protection against malicious code already running as the same user. See the detailed [architecture](docs/architecture.md).

## Provider compatibility

| Provider path | Request translation | Live qualification |
|---|---|---|
| llama.cpp | OpenAI-compatible chat, native tools, llama.cpp context accounting and profile fields | Qwen3.5-9B only |
| Ollama | OpenAI-compatible chat with Ollama-specific thinking field | No live model qualification |
| LM Studio | Generic OpenAI-compatible request fields | No live model qualification |
| Other loopback OpenAI-compatible endpoint | Common fields and native tool-call protocol assumed | No live model qualification |

The generic profile is intended compatibility. A successful `/v1/models` response does not prove inference, model identity, native tools, context behavior, or template support.

## Quick start

### Requirements

- Node.js 24 or newer.
- Linux terminal qualification was performed on Node.js 24. macOS and Windows are untested and unsupported by this qualification record.
- An already-running local inference server that exposes OpenAI-compatible chat completions. Native tool support depends on the selected server and model.
- Hardware suitable for the model you choose. Model memory requirements vary; LocalAgentOS does not claim a universal minimum.

No model, server, or third-party npm dependency is included. Setup does not install software or download models. Inference endpoints must be loopback addresses.

### Configure and run

From a LocalAgentOS checkout:

```sh
node src/cli.mjs --help
node src/cli.mjs init
node src/cli.mjs status
node src/cli.mjs chat
```

Guided setup asks for the assistant's name and personality, provider, model ID, compatibility profile, context size, workspace, and whether to enable optional search. Choose `generic` for the shared common request fields. Select `qwen3.5` when deliberately testing its Qwen-specific settings; profile choice does not verify model identity or compatibility.

For a non-interactive example using a local llama.cpp server already listening on loopback:

```sh
node src/cli.mjs init \
  --name Atlas \
  --personality 'clear, thoughtful, and concise' \
  --provider llama.cpp \
  --endpoint http://127.0.0.1:8080/v1 \
  --model local-model \
  --profile generic \
  --context 8192
node src/cli.mjs chat
```

`localagent` is the installed command name. Installation from a reviewed local checkout is documented in [Installation and quick start](docs/installation.md). To change inference selection later, use `localagent model set`; it preserves assistant configuration and stored data:

```sh
localagent model set --provider llama.cpp --endpoint http://127.0.0.1:8080/v1 --model local-model --profile generic
```

The assistant can use relevant prior turns supplied in the current working context and explicitly confirmed Archive entries. If an older detail is not present in that request's working context or confirmed Archive, it should say it is unavailable there; it should not invent recall. `/new-session` archives the active conversation, and `/sessions` plus `/resume ID` list and restore archived sessions.

## Persistent knowledge and governed tools

`/learn <fact>` stages an explicit candidate. `/review` shows pending candidates. `/confirm ID` stores a candidate as confirmed knowledge; `/dismiss ID` rejects it. Learning is not extracted automatically. Only confirmed entries can be retrieved as trusted Archive data.

The model proposes tool calls; its output is never authorization. Core validates the proposal, Sentinel applies deterministic capability rules and issues a one-use grant bound to the exact call and registered implementation, Nexus revalidates immediately before dispatch, and Pulse checks bounded results or Archive read-back. Workspace searches require approval showing canonical roots and the exact query. JSON files are excluded, suspicious matching lines are withheld, and results report how many lines were omitted. Secret filtering is heuristic and cannot identify every secret. Filtered results are sent to the configured local model for the active turn; raw workspace tool results are omitted from durable conversation history. Archive reads are query-scoped; writes require explicit operator confirmation. Registered tools are limited; there is no arbitrary shell, system modification, or unrestricted write capability. Forge is a fixed, two-step workspace overview that uses those same authorization checks.

## Privacy and security

Provider and search endpoints are loopback-only. The model receives the bounded context selected for each request, including approved filtered workspace results and relevant confirmed Archive records. Conversation and Archive files are plaintext. The CLI enforces one chat writer per data directory; it does not provide OS-level isolation against same-user processes. `localagent config` and `localagent status` can reveal local paths, assistant settings, hardware data, and model details; review output before sharing. Pulse checks result structure and Archive read-back, not semantic truth.

`SECURITY.md` describes the current scope and the intended GitHub private vulnerability reporting channel. That feature is not enabled, and GitHub documents it for public repositories; maintainers must enable and verify it after the repository becomes public. Do not put sensitive reports in public issues or discussions.

The current live model results, test outcomes, and limits are in the [qualification record](docs/qualification.md).

## Optional web search

Search is disabled by default. Guided setup or `webSearch.enabled` in the local configuration can enable a loopback SearXNG service. Before every search, the CLI displays the exact query and asks for approval. Only that query is sent; the local SearXNG instance may contact external search engines under its own configuration. Search results are untrusted and must be cited by returned title and URL. Live SearXNG was not available during qualification; synthetic responses were used to test approval, denial, and result validation. See [search configuration and privacy details](docs/installation.md#optional-searxng-search).

## Detailed message flow

```mermaid
flowchart LR
    Shell[Shell CLI] -->|user turns and explicit decisions| Core
    Core <-->|complete transcript| History[(Persistent conversation history)]
    Core <-->|confirmed knowledge retrieval and review| Archive[(Archive)]
    Profiles[Model profiles] --> Provider[Provider interface]
    Core -->|native messages and enabled tools| Provider
    Provider --> Adapter[Local provider adapter]
    Adapter -->|loopback inference| Model[Configured local model]
    Model -->|untrusted response and tool proposals| Core
    Core -->|exact proposed operation| Sentinel[Sentinel authorization]
    Sentinel -->|one-use grant| Nexus[Nexus revalidation and dispatch]
    Nexus --> Tools[Registered tools]
    Tools -->|result| Core
    Core --> Pulse[Pulse result checks]
    Pulse -->|verified shape| Core
    Nexus --> Forge[Forge fixed workspace overview]
    Forge -->|bounded project list and search| Tools
    Shell -->|optional exact-query approval| Core
```

See [Architecture](docs/architecture.md) for the detailed component and data-flow description.

## Development

```sh
npm test
npm run check
```

The current [roadmap](ROADMAP.md) separates implemented and experimental work from plans. The [qualification record](docs/qualification.md) reports test and live model evidence with its limits. For contribution guidance, see [CONTRIBUTING.md](CONTRIBUTING.md); security scope and reporting guidance are in [SECURITY.md](SECURITY.md).

## Known limitations

- Only Qwen3.5-9B through llama.cpp has live inference qualification. Other provider/model support is intended compatibility, not a verified claim.
- Exact preflight token accounting is available through llama.cpp. Other supported endpoints use a clearly marked estimate and bounded overflow retries.
- Older conversation selection is bounded and lexical. Full history is stored, but every detail may not be included in a given request.
- SearXNG live behavior has not been qualified. Approved queries may reach external search engines through that service.
- Archive and conversation files are plaintext. Process-local policy is not OS-level isolation and does not protect against a compromised local account.
- Hardware telemetry varies by platform; installed RAM may be unknown and GPU monitoring currently relies on NVIDIA tooling.
- The operator authorized Apache-2.0 for the software source and documentation. No legal entity or individual copyright holder is named; `LocalAgentOS` is used as the project identity. Branding artwork is excluded from this publication tree.

See [qualification](docs/qualification.md), [security](SECURITY.md), and [third-party notices](docs/third-party-notices.md) for full limitations and release blockers.
