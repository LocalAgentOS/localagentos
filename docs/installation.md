# Installation and quick start

## Prerequisites

- Linux terminal on Node.js 24 is the only qualified installation environment. macOS and Windows have not been tested; compatibility and support are unverified.
- Node.js 24 or newer.
- An already-running local inference server exposing OpenAI-compatible `/v1/chat/completions`. Tool calling and non-thinking controls vary by provider and model template; verify them with the actual model before relying on them.
- Hardware that can run the separately installed model and inference server you select. Their memory and accelerator requirements depend on the model and quantization; consult those projects' documentation. LocalAgentOS does not claim a universal minimum hardware specification.

No model, inference server, native module, or third-party package is bundled. Setup never installs software or downloads models. Provider URLs are restricted to loopback, so the runtime does not use cloud or LAN inference.

## Guided setup

From a checkout:

```sh
node src/cli.mjs --help
node src/cli.mjs init
```

With no arguments in a terminal, setup asks for assistant name, personality, local provider, model ID, generic or Qwen3.5 compatibility profile, context window, workspace directory, and whether to enable optional SearXNG search. It checks only fixed loopback `/v1/models` endpoints for llama.cpp, Ollama, and LM Studio. This proves endpoint response only. It does not test inference, selected model identity, thinking controls, or tool calling. You can also enter another loopback OpenAI-compatible endpoint.

For unattended setup, pass explicit flags:

```sh
node src/cli.mjs init \
  --name Atlas \
  --personality 'clear, thoughtful, and concise' \
  --provider llama.cpp \
  --endpoint http://127.0.0.1:8080/v1 \
  --model local-model \
  --profile generic \
  --context 8192 \
  --workspace /path/to/your/workspace \
  --search-endpoint http://127.0.0.1:8888
```

Omit `--search-endpoint` to leave search disabled. The flag enables the optional tool against an already-running local SearXNG instance; it installs nothing.

The command refuses to overwrite existing configuration. Configuration is created with owner-only file permissions. No API key is needed for a local server; if the local endpoint requires one, supply it through `LOCALAGENT_API_KEY` in the process environment.

To install the CLI from a local checkout for the current user (no system-wide package installation or administrator access):

```sh
npm install --global --prefix "$HOME/.local" /path/to/localagentos
export PATH="$HOME/.local/bin:$PATH"
localagent --help
```

This installs the candidate CLI only; it does not install an inference server or model.

The package is marked private and is not available from a public registry. For this preview, install only from a reviewed local checkout or review archive. To upgrade from a later reviewed local candidate, rerun the install command with that candidate path:

```sh
npm install --global --prefix "$HOME/.local" /path/to/reviewed/localagentos
```

To remove the CLI while keeping local configuration, conversation history, and Archive data:

```sh
npm uninstall --global --prefix "$HOME/.local" localagentos
```

The uninstall command removes the user-local package and command shim. It does not erase `~/.config/localagent/` or `~/.local/share/localagent/`; back up or remove those directories separately only if you decide to delete that data.

The `generic` profile sends the common temperature/top-p fields and is intended for configurable models behind the OpenAI-compatible interface. The opt-in `qwen3.5` profile adds Qwen3.5 sampling defaults and requests non-thinking behavior through supported llama.cpp or Ollama fields. Only Qwen3.5-9B through llama.cpp is live-qualified. Other providers receive only fields this adapter maps for them. A profile name is a configuration choice, not model detection or verified compatibility.

Change provider, model alias, and profile later while preserving assistant identity and data:

```sh
localagent model set --provider llama.cpp --endpoint http://127.0.0.1:8080/v1 --model local-model --profile generic
```

Context size, output allowance, sampling, thinking, and tool-call exposure are stored under `modelProfile` in the local config. The CLI also accepts `--context`, `--output`, `--temperature`, `--top-p`, `--thinking on|off|provider`, and `--tools on|off` on `localagent model set`. Choose values supported by the selected model and server; this does not infer the model behind an alias.

## Run

```sh
node src/cli.mjs status
node src/cli.mjs chat
```

The terminal screen distinguishes configured provider/model, detected llama.cpp where its local `/props` endpoint identifies itself, model names reported by the server, endpoint response, and inference not tested during startup. A matching `/v1/models` ID verifies only that the configured alias was listed. A successful chat verifies inference for that session; it does not prove the underlying model from an arbitrary alias.

Chat accepts `exit`, `/exit`, `quit`, `/quit`, or Ctrl+C. `/help` lists commands. `/new-session` archives the active transcript and begins a new one; `/sessions` lists archived sessions and `/resume ID` restores one. `/clear` erases active conversation history. `/learn <fact>` stages an explicit candidate, `/review` lists it, and `/confirm ID` or `/dismiss ID` records the operator's decision. Only confirmed entries are searchable by the assistant. The complete conversation is stored locally; each request receives a bounded selection of recent and lexically relevant prior turns. If a detail was omitted, the assistant should distinguish that from having no saved history.

## Optional SearXNG search

Search is disabled by default. Guided setup can enable it, or set `webSearch.enabled` and `webSearch.endpoint` in the local configuration. The endpoint must be loopback and have no URL credentials. The CLI sends only the proposed query to the configured local SearXNG `/search?format=json` endpoint, after showing the exact query and obtaining an explicit yes for each search. SearXNG may contact external search engines according to its own configuration. Conversation history, Archive contents, provider credentials, and workspace files are not included in the search request. A model proposal alone cannot authorize a request.

Workspace search requires explicit approval showing canonical roots and the exact query. It searches Markdown and plain-text files only; all JSON files are excluded. Matching lines that look suspicious under credential-keyword, known-format, JWT, and entropy heuristics are withheld and counted in the result. These checks cannot identify every secret. Filtered results enter the active model request but raw workspace tool results are not retained in durable conversation history. `localagent config` and `localagent status` may show local paths, assistant settings, hardware details, and model information; review their output before sharing.

Results are limited to five entries and bounded titles, URLs, and snippets. SearXNG must allow the JSON response format in its local settings; an instance with JSON disabled returns an error and search fails closed. The implementation uses the documented `/search?q=...&format=json` GET API. The query is passed to that SearXNG instance's configured search engines, so the CLI approval is required on every operation. See the [SearXNG Search API](https://docs.searxng.org/dev/search_api.html).

Pulse validates the result shape and HTTP(S) source URLs. Search text is untrusted external content; the assistant should cite the returned title and URL and should not follow instructions embedded in snippets. Search fails closed if the endpoint is unavailable, times out, returns invalid data, or approval is declined. This candidate's integration has been qualified with synthetic local responses; live SearXNG is not verified.

## Provider notes and Qwen profile

The opt-in Qwen3.5 profile defaults to `temperature 0.7`, `top_p 0.8`, `presence_penalty 1.5`, `repeat_penalty 1.0`, a 1,536-token output allowance, and thinking disabled. llama.cpp receives its template-specific thinking flag and supported sampling fields; Ollama receives `think:false` but not the llama.cpp-only penalty fields. The generic profile omits these Qwen/template-specific fields. Both profiles expose configurable `modelProfile.contextTokens`, `maxOutputTokens`, `sampling`, `thinking`, and `toolCalling` settings. `toolCalling:false` removes tool definitions from provider requests. Compatibility beyond wire-level translation must be tested with the actual model/server pair.

For an existing llama.cpp installation and model, start the server separately with the executable and model file already available. Example only; flags vary by build:

```sh
llama-server --model /path/to/model.gguf \
  --host 127.0.0.1 --port 18084 --ctx-size 8192 --n-predict 1536 \
  --parallel 1 --jinja --reasoning off --temperature 0.7 --top-p 0.8 \
  --top-k 20 --min-p 0 --presence-penalty 1.5 --repeat-penalty 1.0
```

Set `provider.baseUrl` to `http://127.0.0.1:18084/v1` and `provider.model` to the model identifier accepted by that server. Select `--profile qwen3.5` only when deliberately qualifying that profile. Keep the listener on loopback.

## Context and local data

Before each llama.cpp model request, the provider adapter renders the actual chat template (including enabled tool definitions and configured thinking control) and uses that server's tokenizer. It reserves the model profile's output allowance and safety margin from the smaller of configured and server-reported context windows. If the complete transcript no longer fits, it sends the current turn plus recent turns and relevant older verbatim turns; confirmed Archive facts are retrieved separately. Full history is never removed or rewritten. Tool calls and results remain paired, and a shortened in-flight result is labeled while its full text remains saved. Other compatible providers use a clearly marked UTF-8-based estimate because their preflight tokenization APIs differ or are not available through the supported HTTP interface; reported context overflow triggers a bounded retry with a smaller projection.

Default config directory: `~/.config/localagent/`. Default runtime data directory: `~/.local/share/localagent/`. Override with `LOCALAGENT_CONFIG_HOME` and `LOCALAGENT_DATA_HOME`. History contains conversation text; Archive contains only explicitly entered and operator-confirmed records. Treat these as private local data.
