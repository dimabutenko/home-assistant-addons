# alloy_logs — architecture

## Processes
`run.sh` starts three processes in one container:

| Process | Address | Role |
|---|---|---|
| Alloy | 127.0.0.1:12346 | runs a copy (`/tmp/alloy-config`) of `config_dir/*.alloy` |
| alloy-graph (`backend/`, Go) | 127.0.0.1:12347 | parses `config_dir/*.alloy`, `GET /api/pipeline` |
| nginx | 12345, Supervisor only | Ingress front: stock Alloy UI, `/pipeline/` (static `ui/`), `/pipeline/api/` |

Alloy or nginx exiting stops the add-on. alloy-graph is restarted alone: the UI must never restart log collection.

## Pipeline graph
- **Source of truth: the `.alloy` files.** The Alloy API JSON drops comments and default-valued arguments and rewrites durations, so it
  is used only for component health.
- **Parser:** the official `github.com/grafana/alloy/syntax` module. Every element carries its byte range; `src[start:end]` is its text.
- **UI:** React + [React Flow](https://github.com/xyflow/xyflow) (`@xyflow/react`, MIT), built by Vite. Component graph laid out by
  `@dagrejs/dagre` (MIT). The stage chain has its own recursive layout (`ui/src/model/layout.ts`); `stage.match` is a sub-flow frame.
  elkjs was rejected (size, EPL/GPL).
- **Model (`ui/src/model/`)** has no React: `Stage` with a subclass per stage type, `ContainerStage` for nesting, `UnknownStage` for
  types without a subclass.
- **Ingress:** only relative URLs, no `target="_top"`, no inline or external scripts (CSP `default-src 'self'`).
- **Build:** multi-stage `Dockerfile` with pinned Node and Go and lockfiles; the bundle is not committed. HA builds the image on the host.

## Stage 2: editing (not built)
- Forms first for the stage types in use (replace, match, multiline, regex, template, structured_metadata, static_labels, labels,
  label_drop); other types are edited as text.
- Save: patch only the changed value ranges → `alloy validate` on a copy of the whole folder → backup → write → refresh the running
  copy → `POST /-/reload` → restore the backup if it fails.
- Needs `homeassistant_config:rw`, which covers the whole HA config folder: add `apparmor.txt` that limits writes to `/config/alloy`.
