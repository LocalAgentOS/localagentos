# Component and release-content inventory

## Included in the candidate

- CLI entrypoint and configuration loader.
- Core bounded native conversation loop and local history store.
- Fixed two-step Forge workspace overview that composes bounded, individually authorized read tools.
- Generic OpenAI-compatible provider interface and configurable profiles, including opt-in Qwen3.5 settings; only Qwen3.5-9B through llama.cpp is live-qualified. Includes provider-owned token accounting, bounded loopback discovery, guided setup, and terminal startup/status presentation.
- Sentinel one-use read/archive grants and Nexus dispatch-time revalidation.
- Pulse result-shape and Archive read-back checks.
- Archive pending/confirmed learning records.
- Calculator, local date/time, CPU/RAM/optional GPU/storage/OS specifications, fresh status, configured project listing, bounded workspace text search, confirmed Archive search, and optional operator-approved loopback SearXNG search.
- Synthetic automated tests, example configuration, user and contributor documentation, and read-only CI workflow.
- Branding and non-code artwork are excluded from this publication tree; no banner, logo, social-preview, or terminal-demo images are shipped.

## Explicitly excluded

- Operator-specific assistant identities, profiles, histories, and runtime records.
- Personal memories, project journals, receipts, and other user-specific local data.
- Credentials, environment files, private keys, logs, ignored artifacts, caches, build outputs, downloaded model weights, and inference-server binaries.
- Git history, remotes, author metadata, and source-repository deployment metadata.
- HTTP production control plane, service units/accounts, production activation/deployment tooling, and host maintenance scripts.
- Graphical desktop applications and integrations, including Hyprland, Wayland, Waybar, GTK, WebKit, desktop themes, boot customization, and personal workstation integrations.
- Voice/audio adapters, hosted/cloud inference integrations, generic internet-fetch access, arbitrary shell execution, system modification, and unrestricted file writes. Optional web search is restricted to the configured local SearXNG endpoint and per-query approval.
- Unreviewed third-party source or dependencies.

The candidate was authored as a separate codebase with an explicit file allowlist. It contains no copied Git history and no generated runtime state. See [`MANIFEST.txt`](../MANIFEST.txt) for the exact candidate file list.
