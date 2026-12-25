# alloy_logs — architecture

## Processes
`run.sh` starts three processes in one container:

| Process | Address | Role |
|---|---|---|
| Alloy | 127.0.0.1:12346 | runs a copy (`/tmp/alloy-config`) of `config_dir/*.alloy` |
| alloy-graph (`backend/`, Go) | 127.0.0.1:12347 | parses `config_dir/*.alloy`, `GET /api/pipeline`; saves them, `PUT /api/file` |
| nginx | 12345, Supervisor only | Ingress front: stock Alloy UI, `/pipeline/` (static `ui/`), `/pipeline/api/` |

Alloy or nginx exiting stops the add-on. alloy-graph is restarted alone: the UI must never restart log collection.

## Pipeline graph
- **Source of truth: the `.alloy` files.** The Alloy API JSON drops comments and default-valued arguments and rewrites durations, so it
  is used only for component health.
  The line counters on the cards come from Alloy's `GET /metrics`, matched to a component by its `component_id` label.
- **Parser:** the official `github.com/grafana/alloy/syntax` module. Every element carries its byte range; `src[start:end]` is its text.
- **UI:** React + [React Flow](https://github.com/xyflow/xyflow) (`@xyflow/react`, MIT), built by Vite. Component graph laid out by
  `@dagrejs/dagre` (MIT). The stage chain has its own recursive layout (`ui/src/model/layout.ts`); `stage.match` is a sub-flow frame.
  elkjs was rejected (size, EPL/GPL).
- **Model (`ui/src/model/`)** has no React: `Stage` with a subclass per stage type, `ContainerStage` for nesting, `UnknownStage` for
  types without a subclass.
- **Ingress:** only relative URLs, no `target="_top"`, no inline or external scripts (CSP `default-src 'self'`).
- **Build:** multi-stage `Dockerfile` with pinned Node and Go and lockfiles; the bundle is not committed. HA builds the image on the host.

## Stage 2: editing (0.4.0)
- **The master copy of the config files is on HA.** The UI has a download button to carry them elsewhere.
- 0.4.0: a text editor per component or stage, with a separate multi-line field for its comment (the `//` lines directly above it),
  and a diff before saving. Forms for the stage types in use (replace, match, multiline, regex, template, structured_metadata,
  static_labels, labels, label_drop) come later and have the same comment field.
- **Save writes the whole file.** The new content is the original text with the edited comment and element replaced; a file is never
  regenerated from the model, so everything else stays byte for byte. A save based on an outdated file (changed outside the UI) is
  rejected.
- **Stage operations** (add, delete, reorder, move into or out of `stage.match`; `ui/src/model/chain.ts`): operations change a tree of
  stages, and the new file is assembled from the original lines and the final tree, not by replaying the operations, so a change that
  is taken back gives the original bytes. Stages are moved as whole lines with the comment directly above them. All pending changes
  belong to one `loki.process` and are saved at once; saved text cannot be edited meanwhile. No backend change.
- Save order: `alloy validate` on a copy of the whole folder → backup to `/data` → atomic write → refresh the running copy →
  `POST /-/reload` → restore the backup if it fails. Details: `docs/tasks/04-save-backend.md`, `backend/save.go`.
- **A reload that succeeds is not a working pipeline:** some errors only show at run time (a taken listen port: reload returns 200).
  The save does not roll these back.
- The files are in the add-on's own config folder (`app_config:rw`, `/config`), so no write access to the HA config folder and no
  AppArmor profile are needed. Editing is off when `config_dir` points elsewhere. The HA config folder is not mapped
  (since 0.4.1).
