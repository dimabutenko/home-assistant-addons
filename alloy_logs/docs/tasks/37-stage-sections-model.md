# 37 — Stage sections and match results: model

**Goal:** the model answers, for a list of stages, how they group into sections and what each `stage.match` does, as
the chosen mockup shows it (`ARCHITECTURE.md`, "Angular front end").

## Scope
- `ui/src/model/sections.ts` and `sections.test.ts` (added to `npm test`). No page code.
- **Writes of a stage:** the label and structured metadata names it sets: `static_labels` (constant), `labels` and
  `structured_metadata` (computed), `regex` and `pattern` with `labels_from_groups`. A `match` has the writes of all
  its inner stages, at any depth. Check in the Alloy documentation whether `cri` and `docker` set labels by themselves.
- **Sections:** a run of consecutive top-level stages.
  - Writing stages whose name sets overlap (with the names collected by the run so far) form one section "Writes
    <names>"; structured metadata is marked as such.
  - `label_drop`, `label_keep` and `structured_metadata_drop` form a section "Removes".
  - The other stages form a section "Changes the line" if one of them rewrites the line, "Drops lines" if they only
    filter, else "Other".
- **Result of a `match`:** `name = value` for a constant, `name ← source` for a computed value, plus "changes the
  line" when an inner stage rewrites it, and the number of inner stages. `action = "drop"` gives "drops lines".
- **Source of a computed value:** the extracted name is traced back through the earlier stages of the same chain
  (named groups of `regex`/`pattern`, `json`/`logfmt` entries, `template` references) to the `source` they read; the
  default is "line". A name that no stage creates is shown as it is.

## Constraints
- No framework imports; no change to the behaviour of the other model files.
- A value that is not a literal is shown as its raw text, a source that cannot be told as `?`; nothing is guessed.

## Verification
`cd ui && npm test && npm run build`. The test chain has the structure of the mockup (`loki.process "journal"`,
written as a fixture without private values).

## Definition of Done
Tests cover each section kind, the overlap rule, nested and dropping `match`, and the source tracing; index and
handoff updated.

## As built (2026-12-26)
- `ui/src/model/sections.ts`: `sections()`, `matchResult()`, `resultText()`, `writeText()`.
- `cri` and `docker` set the label `stream` and rewrite the line (source of Alloy v1.23.0, `cri.go` `setCRIProperties`,
  `docker.go`; the reference page says so for `docker` only). So they form a "Writes stream" section.
- The extracted values of `cri`, `docker` and `geoip` are not traced; such a name is shown as it is.
- A match is traced with the stages before it, outer ones included.
- `structured_metadata` with `regex` writes an entry `matching <regex>`; `label_keep` removes `all except <names>`.

## Verification results
`npm test` (119) and `npm run build` in `ui/`.
