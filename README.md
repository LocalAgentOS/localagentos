<p align="center">
  <img src="docs/assets/banner.png" width="100%" alt="LocalAgentOS: Your Hardware. Your Intelligence. Your Control.">
</p>
<p align="center">A local-first runtime for persistent, personalized AI assistants with governed tools.</p>

![Developer Preview](https://img.shields.io/badge/version-0.1.0--preview-367BFF)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-24%2B-339933)
![Platform](https://img.shields.io/badge/qualified-Linux-367BFF)
[![CI](https://github.com/LocalAgentOS/localagentos/actions/workflows/ci.yml/badge.svg)](https://github.com/LocalAgentOS/localagentos/actions/workflows/ci.yml)

[Quick start](#quick-start) · [Features](#features) · [Demo](#localagentos-in-action) · [Architecture](#architecture) · [Roadmap](ROADMAP.md)

## More than a model endpoint

LocalAgentOS gives a local language model a persistent assistant identity, conversation history, confirmed knowledge and tools with explicit authorization. These capabilities live in the runtime, outside the model weights.

The goal is an assistant that runs on your hardware, remembers what matters across sessions and helps you accomplish tasks while keeping you in control.

*Augment, not replace.*

## Project vision

LocalAgentOS is an independent open-source project founded and maintained by its creator. Its mission is to make persistent, personalized AI assistants practical and accessible on affordable consumer hardware, without requiring cloud inference or a paid inference API.

The project explores how much useful assistant intelligence can come from a well-designed runtime rather than increasingly large models alone. By separating memory, identity, tool authorization and execution from the model, LocalAgentOS aims to give users greater control over how their assistants operate and evolve.

The first public Developer Preview establishes a working foundation: 57 passing automated regression tests, an independent security review with documented limitations, live qualification with a local 9B model, and continuous integration on GitHub.

Future development will focus on reliability, security, accessibility, broader local model compatibility, better memory and context management, and contributor-friendly development workflows. These are development goals, not claims about features already shipped.

## AI-assisted development

OpenAI Codex has played an instrumental role in implementing, testing, debugging and documenting LocalAgentOS. The project follows a maintainer-directed development process in which AI-assisted changes are reviewed and tested before release, with independent review used for security-sensitive milestones.

Continued access to capable coding assistants would help the maintainer sustain development, improve regression coverage, address security findings, maintain compatibility and make the project more approachable for contributors.

## Features

<p align="center">
  <img src="docs/assets/features.png" width="100%" alt="CLI-First · Modular · Governed · Persistent · Local-First · Configurable Models">
</p>

| Capability | Developer Preview |
| --- | --- |
| Local inference | Connect to a loopback OpenAI-compatible inference server. |
| Personalized assistant | Configure the assistant's name, personality and model. |
| Persistent conversations | Continue conversations and resume archived sessions. |
| Confirmed knowledge | Teach the assistant facts through explicit review and confirmation. |
| Governed tools | Calculator, clock, system information, approved workspace searches and knowledge retrieval. |
| Configurable models | Model profiles and provider adapters keep assistant state separate from inference selection. |
| Optional web search | Connect a local SearXNG instance, with approval for each query. |

## What it can do today

The December 15, 2026 live qualification exercised real local inference with Qwen3.5-9B through llama.cpp.

| Example | Observed result |
| --- | --- |
| Calculate 37 × 19 | 703, using the calculator tool |
| Identify the host operating system | Ubuntu |
| Teach a synthetic meeting-day fact | Reviewed and confirmed in persistent knowledge |
| Restart the assistant and recall that fact | Thursday |
| Search an approved synthetic workspace | Retrieved relevant notes and withheld a tested credential-bearing line |

These are summarized live test results, not a simulated terminal screenshot. See the [qualification record](docs/qualification.md) for the evidence, test conditions and limitations.

## LocalAgentOS in action

These demonstrations are sanitized visual renderings of recorded live CLI sessions using a disposable assistant named Atlas, synthetic data and a local llama.cpp endpoint. They are not mock conversations or raw terminal screenshots.

### Conversation and tools

![Atlas answers questions, calculates 37 times 19 as 703 and identifies Linux](docs/assets/01-conversation-tools.svg)

<details>
<summary><strong>Persistent knowledge and recall after restart</strong></summary>

The operator stages a fact, reviews and confirms it, then starts a fresh CLI process and asks Atlas to recall it.

![Explicit learning, confirmation and recall in separate CLI processes](docs/assets/02-learning-restart.svg)

</details>

<details>
<summary><strong>Workspace search with visible approval</strong></summary>

The runtime displays the query and workspace scope before asking permission to search. The synthetic local path is redacted in this rendering.

![Workspace search waits for operator approval before Atlas returns the matching note](docs/assets/03-approved-search.svg)

</details>

## Quick start

You need Linux, Node.js 24 and an already-running local OpenAI-compatible inference server. No model weights or inference engine are bundled.

```bash
git clone https://github.com/LocalAgentOS/localagentos.git
cd localagentos
node src/cli.mjs init
node src/cli.mjs chat
```

Guided setup lets you choose your assistant identity, local provider, model, context size and workspace.

Useful commands inside chat:

| Command | Purpose |
| --- | --- |
| `/learn <fact>` | Stage knowledge for review |
| `/review` | List pending knowledge |
| `/confirm ID` | Confirm a knowledge entry |
| `/dismiss ID` | Reject a pending entry |
| `/new-session` | Archive the current conversation and start fresh |
| `/sessions` | List archived sessions |
| `/resume ID` | Resume an archived session |

For installation as the `localagent` command, provider configuration and optional search, see the [installation guide](docs/installation.md).

## Architecture

```mermaid
flowchart LR
    User[Terminal] <--> Core
    Core <--> Model[Local model provider]
    Core <--> History[(Conversation history)]
    Core <--> Archive[(Confirmed knowledge)]
    Core --> Sentinel[Authorization]
    Sentinel --> Nexus[Tool execution]
    Nexus --> Tools[Bounded tools]
    Tools --> Core
    Core --> Pulse[Result checks]
    Pulse --> Core
```

Core coordinates conversations, Sentinel evaluates permissions, Nexus executes authorized tools, Archive stores confirmed knowledge, and Pulse checks bounded result structure and read-back.

Read the [architecture guide](docs/architecture.md) for component responsibilities and the detailed message flow.

## Model compatibility

| Provider | Qualification |
| --- | --- |
| llama.cpp | Live-tested with Qwen3.5-9B Q4_K_M |
| Ollama | Request-format tests only |
| LM Studio | Request-format tests only |
| Other loopback OpenAI-compatible endpoints | Intended compatibility; not live-qualified |

The preview is CLI-only and supports one persistent assistant. Learning is explicitly confirmed, not automatic. History and knowledge are stored locally in plaintext. Tool governance is an in-process policy, not an OS sandbox; credential filtering is heuristic. Optional SearXNG may contact external services.

See [security](SECURITY.md) and [qualification](docs/qualification.md) before using sensitive data.

## Development

```bash
npm test
npm run check
```

The preview has 57 passing automated regression tests in its qualification record. GitHub Actions checks the source on Linux with Node.js 24.

- [Roadmap](ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Release notes](RELEASE_NOTES-v0.1.0.md)
- [Report a vulnerability privately](https://github.com/LocalAgentOS/localagentos/security/advisories/new)

## License

Software and documentation are licensed under [Apache-2.0](LICENSE). See [third-party notices](docs/third-party-notices.md) for attribution and artwork boundaries.

Distributed as source on GitHub; npm publication is not enabled.

**LocalAgentOS — Augment, not replace.**
