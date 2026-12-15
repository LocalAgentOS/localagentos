# Architecture

LocalAgentOS v0.1.0 Developer Preview is a single-process CLI. It uses native Node APIs and has no external package dependencies.

```mermaid
flowchart LR
    Shell[Shell CLI] -->|conversation turns and explicit decisions| Core[Core orchestration]
    Core <-->|complete transcript read and append| History[(Persistent conversation history)]
    Core <-->|confirmed knowledge retrieval| Archive[(Archive: pending and confirmed records)]

    Profiles[Configurable model profiles] --> Provider[Provider interface]
    Core -->|native messages and enabled tool definitions| Provider
    Provider -->|provider-specific request translation| Adapter[Local OpenAI-compatible adapter]
    Adapter -->|loopback request| Model[Configured local model]
    Accounting[Provider-owned token accounting] -.-> Adapter
    Model -->|untrusted assistant response and tool proposals| Core

    Core -->|validated exact proposal| Sentinel[Sentinel: exact-scope authorization]
    Sentinel -->|one-use grant| Nexus[Nexus: revalidate and dispatch]
    Nexus --> Registry[Registered tool registry]
    Registry -->|bounded result| Pulse[Pulse: result validation]
    Pulse -->|checked result| Core

    Nexus -->|fixed workspace overview tool| Forge[Forge: bounded workflow]
    Forge -->|project list and workspace search substeps| Sentinel

    Shell -->|explicit learn or review decision| Core
    Core -->|authorized explicit write| Sentinel
    Nexus -->|Archive write after grant| Archive
    Archive -->|read-back| Pulse

    Shell -.->|exact query approval when enabled| Core
    Nexus -.->|approved query only| Search[Optional loopback SearXNG]
    Search -.->|untrusted bounded sources| Pulse
```

The dotted loopback boundaries above describe optional configured search and provider accounting, not extra runtime components. Token accounting is a method exposed by the provider adapter; it does not call itself at runtime.

- **Shell** owns terminal input, display, setup, and explicit learning/review commands.
- **Core** owns the bounded conversation loop, tool proposal validation, and user-facing synthesis. It reads and appends the full durable transcript through the history store. Before each provider request it builds a bounded working projection, retaining the current turn and complete recent/relevant user-turn groups. Tool-call messages and results are selected together. It never rewrites or summarizes omitted turns into remembered facts.
- **Sentinel** applies a fixed per-capability allowlist and argument bounds, requires an operator approval bit for workspace and web search, and issues one-use grants bound to the exact arguments and registered implementation. Unknown capabilities are denied. Archive writes are granted only by explicit CLI operations.
- **Nexus** snapshots the registry when composed, consumes and revalidates each grant against the snapshotted implementation immediately before dispatch, and exposes fixed Archive stage/confirm/dismiss operations. There is no generic shell or arbitrary file-write capability.
- **Archive** stores user-entered pending candidates and confirmed local knowledge. Automatic conversational extraction is absent.
- **Pulse** checks bounded tool-result shape and reads Archive state back after a write before Core reports success. These checks do not independently establish the truth of host-provided values.
- **Forge** is limited to one fixed, two-step, read-only workspace overview. It obtains the same explicit workspace approval before its internal steps; each underlying read retains its own Sentinel -> Nexus -> Pulse path. It has no general planner.
- `workspace_search` requires a terminal confirmation showing canonical roots and the exact query. It traverses at most four configured roots, 120 small files, 2 MB of reads, 20 hits and 8 KB of results; it skips hidden/common sensitive paths and every JSON file, rejects linked or changed files, and withholds suspicious matching lines using sensitive-keyword, credential-format, JWT, and entropy heuristics. Results report the number of matching lines withheld. This is not comprehensive secret detection. Filtered results enter the active provider turn; raw workspace tool results are omitted from durable conversation history.
- Optional `web_search` is absent from the provider tool catalog unless enabled. Before a proposal can receive a Sentinel grant, Shell displays the exact query and requires an explicit operator yes. Nexus dispatches only to the configured loopback SearXNG endpoint; Pulse bounds and validates result structure and source URLs. Search content remains untrusted. The query alone is sent; no conversation, Archive, workspace, or inference credentials are attached.

## Provider-facing interaction

The provider sees ordinary `system`, `user`, `assistant`, and `tool` messages. Native function calls stay linked to their matching tool result by call ID. Complete conversation history remains persistent in local storage; only the per-request working projection omits older turns. When a user asks about an older detail, bounded lexical relevance selects matching verbatim turns. Confirmed Archive records are separately retrieved as user-approved data. The system prompt says that a full local transcript exists, while recall must be limited to turns supplied in the current working context and confirmed Archive facts. It distinguishes omitted details from absent history.

The universal agent loop consumes a generic provider interface and a configurable model profile. The generic profile contains shared context/output bounds, common sampling, optional thinking control, and tool-call exposure. The optional `qwen3.5` profile supplies Qwen qualification defaults; it does not alter the Core loop or any tools, Archive, governance, or workflow code. Only Qwen3.5-9B through llama.cpp has live qualification. `localagent model set` atomically changes provider/model/profile configuration while leaving assistant identity and runtime data paths untouched.

Provider adapters own wire translation, declared request capabilities, and token accounting. llama.cpp exact accounting renders the actual messages and enabled tools through `/apply-template`, then counts with `/tokenize`; its actual template arguments mirror an explicitly configured thinking setting. Context selection reserves the model profile's output and safety allowances against the smaller of configured and server-reported windows. Other adapters use a marked UTF-8/2 estimate and up to two bounded provider-overflow retries. None of those provider-specific details enter Core.

The adapter sends only the common temperature/top-p fields for the generic profile. llama.cpp can receive configured extended sampling fields and an explicit template thinking flag. Ollama receives an explicit `think` field only when configured; it does not receive llama.cpp-only penalties. Other compatible adapters receive common fields only. Tool definitions are sent only when modelProfile.toolCalling is enabled. The adapter's request-format support is intended compatibility; `/v1/models` response is just reachability. A real conversation and successful native tool call are needed to verify a model/server combination. Configured IDs and aliases are not proof of underlying model identity.

## Tool and data boundaries

Registered tools are calculator, current local date/time, CPU/core, available RAM, optional NVIDIA GPU/VRAM, storage and OS facts, fresh host/process status and provider endpoint reachability, configured workspace directory listing/search, and query-scoped confirmed Archive search. Optional SearXNG search is added only when configured and enabled. GPU telemetry currently depends on `nvidia-smi`; unsupported measurements are labeled unavailable. Provider status can fingerprint llama.cpp through its local `/props` route and display the server-reported model file basename; other providers remain identified by configuration and any listed model IDs. Endpoint reachability and model listing do not prove inference readiness. Workspace roots are capped, deduplicated and screened against broad home/system roots. Workspace file reads use no-follow opens, file identity checks and a single-link requirement where supported. Hardware probes report Linux usable/free/available memory separately and label installed capacity unknown; storage falls back to the current working volume when configured roots are unavailable.

Archive writes are available only through explicit CLI learning and review commands. Persisted records are schema-checked and bounded; writes use owner-only local files, atomic replacement, unique candidate IDs, and read-back checks. Confirmed excerpts enter the provider request as a separate user-role JSON data message, not system instructions, and this ephemeral projection is excluded from saved history. This preview does not encrypt its history or Archive files and does not claim resistance to a compromised local account.

## Persistence and trust boundary

The CLI acquires an exclusive data-directory session lock before chat and releases it on exit. This prevents supported LocalAgentOS chat sessions from silently overwriting each other's history. It does not serialize unrelated programs or direct edits. Atomic replacement avoids partially written JSON, but neither history nor Archive is fsynced; power-loss durability is not guaranteed. History is bounded to 16 MB and Archive to 8 MB/5,000 records. Storage remains plaintext and local-account protected.

All Sentinel, Nexus, Pulse, registry and approval checks execute in one trusted Node process. They are not an OS sandbox, process boundary, or protection from malicious same-user code. Registry snapshotting prevents later Map mutation from changing dispatched handlers, but does not protect against compromised code inside the process.

## Runtime identity and assistant identity

LocalAgentOS is the runtime identity. Assistant name and personality are separate values in the user's config. No operator-specific profile, private assistant identity, or default workspace path is part of the release candidate.
