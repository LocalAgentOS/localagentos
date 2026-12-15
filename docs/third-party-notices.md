# Third-party notices and attribution

## Project license and identity

The operator has authorized the LocalAgentOS software source and project
documentation in this publication tree under Apache License 2.0. The unmodified
license text is in [`LICENSE`](../LICENSE), and `package.json` declares
`Apache-2.0` while retaining `private: true`.

The project identity is **LocalAgentOS**, associated with
`LocalAgentOS/localagentos`. This identity does not name a legal entity or
individual copyright holder. No copyright-holder line has been invented.

## Third-party material

- No third-party npm runtime or development dependencies are declared or
  bundled. Tests use Node.js built-ins.
- The GitHub Actions workflow references pinned upstream `actions/checkout`
  and `actions/setup-node` revisions; their source is not copied or bundled.
- Node.js, npm, llama.cpp, Ollama, LM Studio, SearXNG, and the Qwen3.5 model
  are external products or artifacts. No binaries, model weights, or source
  for those projects are included. Names identify external software only; no
  affiliation or endorsement is claimed.
- The publication candidate excluded private development history. Static inspection found no vendored
  third-party source or additional package manifests. This review does not
  independently establish authorship of every pre-existing source or
  documentation file.

## Excluded artwork and marks

Branding and other non-code artwork are excluded from this publication tree.
The Apache license does not grant trademark rights. Do not add logos, banners,
social-preview artwork, or the historical terminal illustration without
separate rights and provenance review. The original assets remain outside this
tree and unchanged, including their embedded provenance metadata.

No trademark clearance or endorsement permission is claimed. Private vulnerability reporting is enabled; conduct-enforcement arrangements are still pending. see [`SECURITY.md`](../SECURITY.md) and
[`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md).
