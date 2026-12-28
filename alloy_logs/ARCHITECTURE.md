# alloy_logs — architecture

## Processes
`run.sh` starts three processes in one container:

| Process | Address | Role |
|---|---|---|
| Alloy | 127.0.0.1:12346 | runs a copy (`/tmp/alloy-config`) of `config_dir/*.alloy` |
| alloy-graph (`backend/`, Go) | 127.0.0.1:12347 | parses `config_dir/*.alloy`, `GET /api/pipeline`; saves them, `PUT /api/file` |
| nginx | 12345, Supervisor only | Ingress front: `/` redirects to `/pipeline/` (static `web/`), `/pipeline/api/`; of Alloy only `GET /api/v0/web/` (its two streams, `graph` and `debug/`, as `application/octet-stream`: Ingress holds a compressed stream back), `/-/ready`, `/-/healthy`, `/metrics` |

`run.sh` adds one generated file to the copy, `zz-logging.alloy`: the `logging` block and, with the option `live_debugging`,
the `livedebugging` block (not when a config file has one).

Alloy or nginx exiting stops the add-on. alloy-graph is restarted alone: the UI must never restart log collection.

The stock Alloy UI is not served (task 91, the user's decision): our page shows what it showed. A new request of `web/`
to Alloy needs a path in `nginx.conf`.

## Pipeline graph
- **Source of truth: the `.alloy` files.** The Alloy API JSON drops comments and default-valued arguments and rewrites durations, so it
  is used only for component health and, in the side panel, for what
  only the running Alloy knows (task 88, `web/src/model/detail.ts`): the health message, the arguments in effect, exports and
  debug info. Secrets arrive already masked from Alloy; the page adds no masking of its own.
  The line counters on the cards come from Alloy's `GET /metrics`, matched to a component by its `component_id` label.
  The rates on the lines of the graph (task 90, `web/src/model/graph-rates.ts`) come from `GET /api/v0/web/graph?window=5`,
  the stream of the graph of the stock Alloy UI, read only while our graph is on the page. It does not need `live_debugging`
  (Alloy computes no entry texts for it). Alloy registers the components that exist when the stream opens, and reports
  rates per component, not per line: every line out of a fork shows the whole rate unless Alloy names the targets.
- **Parser:** the official `github.com/grafana/alloy/syntax` module. Every element carries its byte range; `src[start:end]` is its text.
- **UI:** Angular + Angular Material (`web/`), see "Angular front end". The React page was removed in 0.29.0.
- **Model (`web/src/model/`)** is free of the UI framework: `Stage` with a subclass per stage type, `ContainerStage` for
  nesting, `UnknownStage` for types without a subclass. Its tests run with `node --test`.
- **Ingress:** only relative URLs, no `target="_top"`, no inline or external scripts (CSP `default-src 'self'`).
- **Build:** multi-stage `Dockerfile` with pinned Node and Go and lockfiles; the bundle is not committed. HA builds the image on the host.

## Angular front end (decided by the user, 2026-12-26; specs 37-45; switched in 0.29.0)
- The page is **Angular + Angular Material** in `web/`; the backend and the model of the React page stayed.
- The user reviews the page as a whole, after the removal of React (2026-12-26).
- **Dry runs are not ported** (stages, rules, sample, captured lines): debugging is to be designed anew. The switched
  add-on has none until then; the backend endpoints stay.
- **Stage page** (decided by the user, 2026-12-26, after seeing A2/A3 built; built in task 46): one list in file order, no section headers, no tree mode. A card shows the type and
  below it the comment (cut, whole in the tooltip), never code. Each `stage.match` opens by its own arrow. The form of
  the selected stage is on the right. Stages move by the buttons of the panel; dragging in the list is a possible later
  task, so a stage cannot be moved into or out of a `match` until then.
- **Forms** (decided by the user, 2026-12-26; tasks 47, 48): the approach of `twinkly_garland` task 09: titled cards by
  meaning, groups declared with the block types in the model, outlined fields, "?" as a standard icon button, Delete
  apart, lists typed as chips.
- **Built in task 47:** `Block.groups` gives the cards of a form (`groups` of a stage type in `web/src/model/stage.ts`,
  else one card `Settings`). Shared by every block: `app-help` (the `?`), `app-list` (chips; the value stays the
  comma-joined text), slide toggles, nested blocks as cards. Icons: `web/src/icon.ts`.
- **Built in task 48:** every panel is `app-side` with the pinned footer. Component types declare `groups` in
  `component.ts`, a rule in `rule.ts`. Several receivers are a `mat-select multiple` (those in the text keep their order,
  a new one goes behind them), a map is rows of outlined fields, the types of a new block are lists in a card per kind.
  `Form | Code` is hidden, not removed, under unsaved input: removed, the form moved away from an open list.
- **Rules page:** numbered tiles, dragged within the list; the operations of a rule are in its panel, as for stages.
- Pending changes of a chain live in one root service (`web/src/editor.ts`), for the stage page and the rules page.
- **Selector builder** (decided by the user, 2026-12-26; specs 49, 50): the `selector` of `stage.match` is edited as label
  and line conditions, with the text field kept as the source; an own parser in `web/src/model/`, nothing ready fits.
  A beginning of a line can be made from a line of the live debugging or a pasted one.

### Selector builder
- **Line filters of `stage.match`** (read in the source of Alloy v1.23.0, `internal/component/common/logql`, and seen with
  its `validate` for `| json`): only `|=`, `!=`, `|~`, `!~`, also chained with `or`; no pattern filter (`|>`, `!>`), no
  `ip()`, no other stage; at least one label matcher.
- `web/src/model/selector.ts`: own parser of that subset without `or`. Each condition keeps its source text until it is
  edited. A line condition is a regex: `|=` and `!=` are read as the regex of their text, and a condition that is one
  piece of text is written as `|=` / `!=`, anything else as `|~` / `!~`. A text it does not read comes with the reason.
- Window (task 56): `web/src/selector-editor.ts`, label conditions and one chain of blocks per line condition
  (`web/src/regex-blocks.ts`, shared with the regex window). A line passes when all line conditions hold: the page asks
  `api/match` once per condition and combines the answers (`filtered` in `model/match.ts`). The builder of task 49 above
  the field is gone.

### Block editor (decided by the user, 2026-12-26; specs 51-58; released in 0.31.0)
- Replaces the selector builder of tasks 49 and 50, which were never released: too many inputs in the panel, selected parts
  of a sample could not be deleted.
- Every regex field and the `selector` of `stage.match` open a popup from a pencil inside the field: the expression is
  a chain of blocks, what the blocks cannot say stays raw text, and an untouched expression is not changed.
- Matching on sample lines is done by the backend with Go `regexp` (RE2), not by the browser.
- The `?` of a form field is a `matSuffix` inside it, after the pencil (task 57). It takes pointer events, so it opens in
  a disabled field too. `app-list` renders its own: Material does not see a suffix projected through a component.
  Controls without a field keep the button beside them.
- Matching (task 53): `POST api/match` (`backend/match.go`) takes the expression, whether it is the whole value, and
  lines; it answers the compile error or per line the first match and its groups **in UTF-16 code units**. It stores and
  logs nothing. `web/src/match-lines.ts` shows it in the window; live lines come from `web/src/live-lines.ts`.
- Every regex field (task 55): `RegexField.use` says what the result means. The preview of `stage.replace` is
  computed by the backend (all matches, groups only, a template as written), as `replace.go` does.
- Blocks from a selection (task 54): a piece selected in a checked line is added after the selected block
  (`pickedOffers`, `addPicked` in `model/regex-edit.ts`); only blocks that match it are offered. It replaced the sample
  line of task 50. The offers keep a fixed place under the lines: a layout that moves while the mouse selects spoils the
  selection.
- `web/src/model/regex.ts`: `parseRegex` / `writeRegex` / `editBlock`. A block keeps its `source`; a group has none, its
  blocks have theirs. `raw` is always the whole expression, with the reason. The limit of two levels counts "one of"
  (also the top-level `|`), not optional or captured pieces, as the accepted mockup does.
- Window (task 52): `web/src/regex-editor.ts` (a Material dialog) on the pure operations of `model/regex-edit.ts`; a
  field opens it when its class is `RegexField` (`wholeValue`: relabel). The blocks are the state and the result text
  is written from them; typing the result reads it again. **Apply** changes the field only when the text differs.

### Skeleton, build and CSP (task 38)
- `web/`: Angular 22.3.4 (zoneless), Angular Material and CDK 22.3.5, `@angular/build` and CLI 22.3.2, TypeScript 6.0.3,
  rxjs 7.8.2 (lockfile). `npm test` runs the tests of the model and type-checks them (`tsconfig.test.json`,
  `@types/node`); there are no tests of the components, only the browser checks of `docs/tasks/`.
- Build memory (peak working set, Windows): 1.2 GB by default, 0.8 GB with one worker and no parallel type check, which
  the `Dockerfile` sets; the Vite build of the React page took 0.2 GB. The build on the HA host is not tried.
- The logo and Roboto (regular face only) are in `web/src/assets/` (`NOTICE.md` there).
- `angular.json`: critical CSS and font inlining off, `baseHref` `./`, `.svg` through the `file` loader.
- **CSP:** `default-src 'self'; style-src 'self' 'nonce-<id>'`. Material adds `<style>` elements at run time; without
  the nonce the browser blocks them. No `'unsafe-inline'`. `index.html` carries the placeholder `CSP_NONCE` in
  `ngCspNonce`; the build copies it to its own `<link>` and `<script>` tags.
- nginx (`nginx.conf`): `$request_id` is 16 random bytes, new per request.
  The page is never stored and never answered with 304, so a body cannot meet the header of another response.
  `/pipeline/` reaches the exact location through the index redirect. `docs/tasks/45-check/` runs the real
  `nginx.conf` on Windows.

### Component graph (task 39)
**`@foblex/flow` 19.5.0** (MIT; decided by the user, 2026-12-26) over `@dagrejs/dagre` 3.1.5 (MIT, with
`@dagrejs/graphlib` 4.1.0, MIT), the layout the React page used. Added to `web/` in task 40. The model to follow is
`docs/tasks/39-spike/foblex/look/`: initial total of its build 832 kB (187 kB transferred), made-up data included.
- Why: nothing in the package is patched; connecting works from the keyboard.
- Look, after the call center, marketing automation and AI model builder examples of flow.foblex.com: 224x84 cards
  (kind icon and colour, title, label, count, rate, health or "sends nowhere"), dotted background, arrows, config links
  dashed, minimap, a toolbar above the canvas (direction, zoom, Fit view), a vertical collapsible legend with the icons
  of the cards. Direction: top to bottom by default, switchable to left to right. Icons are own inline SVG paths.
- Theme: the library's tokens and only its flow, connection, background and minimap parts, mapped to Material tokens;
  its dark tokens need the class `dark` on the root, set from the system preference.
- **Never use the arrow markers of the library** (`f-connection-marker-arrow`, `svg[fMarker]`): they are inserted through
  `innerHTML` with a `style` attribute, which the CSP blocks. The page draws its own `<marker>`, set by `marker-end` in CSS.
- The canvas is one tab stop; arrows move over cards and lines (the active one is in `aria-activedescendant`). Keys of
  what the page does not offer (move, delete) are switched off with `withA11y({ keys })`, its instructions replaced by
  `messages`.
- Connecting (task 42): from a source port to a target port, by drag or by `C`, arrows, Enter. A source port lists the
  ports that `Wiring.matches` allows (`fCanBeConnectedTo`) and is off without any: an empty list means "every port".
- A component that wraps the side panel has `display: contents`, else the panel is not the child of the flex row.
- One own tooltip (`web/src/tooltip.ts`) on the CDK overlay; its pane takes no pointer events, or it would catch a tap on
  what it covers. The card `?` mark is for touch.
- A change of the components or lines makes a new graph component, so the view is fitted; anything else updates it in
  place. The files, the health and the counters are read every 5 s while the page is visible.
- A drag by a tile moves the view and ends with a click; the start is taken in the capture phase, because the library
  keeps a touch from the cards.
- Not used: `ngx-vflow` 3.0.1 (needs a patched package for the CSP, no connecting from the keyboard; `docs/tasks/39-spike/`).
  Looked at, not prototyped: `ng-diagram` 1.4.0, `@swimlane/ngx-graph` 13.0.0. Own SVG drawing: pan, zoom, drag to
  connect and focus would be our code.

## Stage 2: editing (0.4.0)
- **The master copy of the config files is on HA.** The UI has a download button to carry them elsewhere.
- 0.4.0: a text editor per component or stage, with a separate multi-line field for its comment (the `//` lines directly above it),
  and a diff before saving. Forms for the stage types in use (replace, match, multiline, regex, template, structured_metadata,
  static_labels, labels, label_drop) come later and have the same comment field.
- **Save writes the whole file.** The new content is the original text with the edited comment and element replaced; a file is never
  regenerated from the model, so everything else stays byte for byte. A save based on an outdated file (changed outside the UI) is
  rejected.
- **Stage operations** (add, delete, reorder, move into or out of `stage.match`; `web/src/model/chain.ts`): operations change a tree of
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

## Stage 3: forms and building pipelines (0.7.0, tasks 12-16 and 18, implemented)

### One model for every block
Components, `stage.*`, `rule` and settings blocks (`listener`, `endpoint`, ...) are all Alloy blocks. They share one class tree
in `web/src/model/` (no React there):

```
Block                      comment, byte range, fields, summary(), validate(), template(), edit -> new text
├─ Component               id, label, kind, title, what it exports and what it can be connected to
│  ├─ RelabelComponent     loki.relabel (also discovery.relabel, prometheus.relabel): ordered rules
│  ├─ (sources)            declarations only
│  ├─ ProcessComponent     ordered stages
│  ├─ WriteComponent       endpoints
│  └─ UnknownComponent     text editor only
├─ Stage                   MatchStage, SingleValueStage (the argument is declared), UnknownStage
├─ Rule                    one class; which fields an action allows is a table, not eleven subclasses
└─ SettingsBlock           listener, http, endpoint: described by their fields alone

Field                      name, default, required, parse(raw), format(value), validate(value)
└─ StringField, NumberField, ListField, EnumField, MapField, ReferenceField
```

- **Hints** are part of the declarations (`hint`; `attrs` and `blocks` describe the source text), checked by `hints.test.ts`.
  One `Tooltip` shows them.
- **A new type is a declaration** (fields, summary) in the table of its kind (`STAGES` in `stage.ts`, `TYPES` in `component.ts`). It needs no new form, tile or save code.
- **UI: composition, not component inheritance.** One form renders any `Block` from its fields, with one input per `Field` type; one
  tile list, one side panel, one pending-changes and save flow. Logic that differs by type lives in the model classes; a
  component must not branch on a type name.
- **One operation on ordered child blocks.** `chain.ts` becomes generic over blocks: stages (nested) and rules (flat) use the
  same add, delete, move and write-back by whole lines.
- **A form edits the text, it never regenerates it.** Only changed attributes are replaced, added or removed by their byte
  ranges. Unknown attributes and blocks, comments and formatting stay. A value equal to its default that was not in the file is
  not written. A value that is not a literal (`sys.env(...)`, a reference in a string field) is shown and kept as an expression.
- The backend describes blocks the same way: one `Node` struct (comment, range, args) embedded in components, stages and rules.

Exists after task 13: `Block`, the field classes, `Stage`, `ComponentBlock` with `ProcessComponent`, `RelabelComponent`,
`PrometheusRelabelComponent`, `Rule`; `write.ts` writes a block back. The other classes of the tree come with the tasks that need
them. `chain.ts` works on the child blocks that a `ChainKind` describes (`STAGE_CHAIN`, `RULE_CHAIN`); a component returns its
kind. `draft.ts` holds a block that is not in a file yet (new or copied): its form writes into the text it started from.
`web/src/editor.ts` is the only pending-changes flow.

Exists after task 15: nested settings blocks are declarations (`settings.ts`: `SettingsType` with fields, `slots`, `required`,
`repeats`, warnings) and one `SettingsBlock` class instead of a class per type; `writeBlock` changes, adds and removes them
recursively. No class per source or `loki.write`: the declaration is enough. Fields for secrets (`password`, `bearer_token`)
are deliberately absent. A nested block has no comment field (the backend sends none); its comments stay. Connections
(task 18): graph drag and a choice list in the form, see below.

Exists after task 14: `NewComponent` (`create.ts`). A type is creatable
when its declaration has `create`, the starting attributes of its form; the **Add block** list is built from these
declarations. `change.ts` holds the files of one save.

Exists after task 18: **connections**. A declaration `offers` exports by signal (`logs`, `metrics`, `targets`, `rules`); a
`ReferenceField` names its signal and direction: `ForwardField` (a list, points at receivers) and `TakeField` (one
reference, points at a provider). `wiring.ts` is the only place that changes a reference (graph, `NewComponent`; the form
goes through the same fields). It refuses a loop of references, not a loop of drawn lines: a source may send to the block
whose rules it takes. A type is connectable only if it is declared.

Exists after task 22: **stage forms** for the types whose declaration in `STAGES` has `fields` (`group` offers a new one,
`start` is its first text if an empty block would not load). The form components of components and rules render them.
Exists after tasks 23 and 24: every known stage has `fields` (empty for those without settings). `check` names a combination
of values that Alloy rejects. `metrics` and `truncate` declare `slots`, the nested blocks of the component forms; a stage
that is not saved keeps them in `Added.children` and writes them into its first text again on each change. The backend lists
the `rule` blocks of `stage.truncate` as inner blocks, unlike those of the relabel components.

Exists after task 25: **dropped lines** on the stage page, from `loki_process_dropped_lines_total`. Alloy counts by reason
per component, not by stage, and nothing else per stage or rule (`Stage.dropReason`; a shared reason is marked).

Exists after task 16: **removal**. `Wiring.remove` takes a component and every reference to it out as one set of file changes
(a change without content removes the file). A use counts as removable only when it is an item of a declared `ReferenceField`;
anything else refuses the whole removal. `splice.ts` holds the byte-range cuts, `web/src/change.ts` shows a worked-out change
(connect, disconnect, delete).

Exists after task 19: all source types of the user and the Docker and file types have forms. Settings that several types
share are declared once: `clientSettings.ts` (TLS, logins, HTTP client), `serverSettings.ts` (`http`, `grpc`, server TLS),
`sourceSettings.ts` (Docker and file types). `TargetsField` is a list of targets, one per line. Experimental features have
no field (the add-on runs Alloy at the default stability level).

### Dry run (tasks 26-28 implemented)
The page side of the dry runs and of the captured lines (this and the next two sections) was React and went with it
(0.29.0); what it showed is in `CHANGELOG.md` and the task specs.

- `backend/dryrun.go` is the runner (one run at a time, 30 s, `GOMEMLIMIT`, `oom_score_adj` 1000, refused below 300 MiB
  `MemAvailable`, only an allow-listed environment so a rule cannot read the add-on tokens); `dryrun_rules.go` is
  `POST /api/dryrun/rules` `{component, labels}`. A rule may name only the standard library.
- Rules and stages are tried in a **temporary second Alloy** that alloy-graph starts for one run, so the result comes from the
  same engine. The live Alloy and the config folder are not touched.
- Alloy has no result per rule or stage, so the config holds one component per prefix (rules or stages 0..N).
- The config is built only from parsed `rule` and `stage.*` blocks and has no output.
- `dryrun_stages.go` is `POST /api/dryrun/stages` `{component, line, labels}` -> `{input, steps, peakRss, durationMs}`. A step
  is `{timestamp, line, labels, metadata, extracted}`, `{dropped}` (the last one), with `unchecked` (why), `unmatched` or
  `steps` (inside an entered `stage.match`). The line goes in through `loki.source.api` on localhost, the results come from the
  live debugging streams. Details: `docs/tasks/27-dry-run-stages-backend.md`, "As built".
- The page has no dry run since 0.29.0. The endpoints, and the models with their tests (`model/dryrun.ts`, `stagedryrun.ts`,
  `sampledryrun.ts`, `capture.ts`), stay.
- The HA host is short of memory: stage prefixes run in batches of 10, a run is refused when memory is low, and the temporary process
  is the first one the kernel may kill.

### Captured lines (task 32)
- The input of a dry run can be a real line, read by the browser from the live debugging of the running Alloy
  (`api/v0/web/debug/<id>`, parsed in `model/capture.ts`): the `[IN]` of the `loki.process`, or the `Original` labels of the
  sources whose `relabel_rules` take the rules. No backend, nothing stored.
- Next (decided by the user, 2026-12-25): a sample of lines through the dry run of stages with counts per stage and a
  comparison before and after a change. The spike of task 33 is done (matching by a `__dr_line` structured metadata entry,
  numbers in `docs/tasks/33-sample-run-spike.md`), designed below. Then a live feed on the pages of the sources.

### Sample dry run (tasks 34-36 implemented)
- Up to 50 captured lines through the same prefix method: one temporary Alloy per batch of prefixes, all lines in one
  push. A structured metadata entry `__dr_line` (one character per line, so that no `stage.truncate` can cut it) matches
  every result with its line; the backend removes it.
- `backend/dryrun_sample.go`: `POST api/dryrun/sample`, `GET`/`DELETE api/dryrun/sample/{id}`,
  `GET .../{id}/lines/{n}`. The job holds the one dry run lock until it ends. Details: task 34, "As built".
- A job (start, poll, cancel), not one long request: `journal` needs 241 prefixes, 148 s on the development PC, so the
  limits of the one-line run (150 prefixes, 120 s) do not apply to it. It is kept in memory only.
- The answer is per stage the numbers of the lines that reached it, were changed, dropped or joined (`stage.multiline`);
  the entries of one line are read on request.
- Batch of 5 prefixes above 10 lines (peak 220 instead of 288 MiB at 50 lines, Windows); to be confirmed on HA.
- Before and after: `POST api/dryrun/sample` with `{component, base}` takes the push of the finished job `base` (lines,
  labels, timestamps) and its result for every prefix with the same text (by its hash; the inner prefixes of a match too).
  A done job with a base answers `outcome` (`changed`, `nowDropped`, `nowKept`: the entry after the last stage), and the
  line route also answers for the base. Kept in memory: the current job, its base and the last finished one.

### Raw source fields (dropped by the user, 2026-12-25)
The add-on does not change the config to show the source fields; only the stock live debugging is used.
- journal: `__journal_*` are visible in no component of the working pipeline. A branch with no output would show them (a
  second `loki.source.journal` with a `labelmap` to `raw_*` into a `loki.process` without `forward_to`); the trial file
  `05-journal-raw.alloy` was removed from HA at the user's request.
- syslog: the live debugging of `loki.source.syslog` shows the message, the `Original` labels (all `__syslog_*`) and the
  `Mapped` ones (read in the source of Alloy 1.23.0, not opened on HA).
- Decided after that (task 31): an own Alloy build that adds live debugging to the journal and push sources, see
  "Patched Alloy". The add-on runs that build from 0.25.0.
- push: the official `loki.source.api` has no live debugging; the labels are what the clients send.
- Never copy the fields into ordinary labels in the working chain: they would reach Loki as stream labels. The default
  limits (15 label names, values of 2048 characters) reject such entries, and per-entry values make a stream each.
- Findings for a later attempt (Alloy 1.23.0): `relabel_rules` cannot be joined with `array.concat`; the syslog source
  forwards entries that its rules `drop`; the journal and push sources drop an entry without labels. A generator with a
  comparison was built and reverted (commit `14711a7`).

### Patched Alloy (task 31)
- `alloy-patches/`: one patch per change against the tag and commit in `release.env`. Workflow
  `.github/workflows/build-alloy.yml`: apply, test, build linux arm64 (the only architecture the user needs), release
  `alloy-<tag>-patch<N>` from `main`. The binary says `<tag>+alloylogs.<N>`. The add-on `Dockerfile` pins its sha256 and is
  aarch64 only; the tests check its tag and patch level against `release.env`.
- A change of the patches or of the tag goes first to the release (raise `PATCH_LEVEL`), then to the `Dockerfile`, so HA
  never sees a version whose binary does not exist. In between, the `Dockerfile` is one patch level behind.
  A new tag: apply to a clone of it, fix the patches, check the build
  image of the upstream `Dockerfile`.
- Patch 3 (task 60): the live debugging and graph streams of the stock API crashed Alloy on closing under load. To be
  offered upstream; drop it once the pinned tag has the fix.
- Patch 4 (task 62): `GET /api/v0/web/debug/<loki.process>?steps=1` streams one JSON object per stage and entry, and
  nothing else; without the parameter the stream is the stock one. Fields: `gen` (pipeline build), `id` (entry), `n`
  (number within the entry, a gap is a loss), `stage` (`0` input, `31.2` inside a match), then only the changed of `time`,
  `line`, `labels`, `meta`, `extracted`; `into` when `multiline` or `cri` joined the entry into another; `{"lost":N}` when
  the reader is too slow. A dropped entry just ends. Steps are computed only while such a reader exists.
- Patch 5 (task 71): the live debugging messages of `loki.source.journal`, `.syslog` and `.api` give `TS` as
  `RFC3339Nano`, and it is the time the entry is forwarded with (of a dropped push entry: the client's).
- Patch 6 (task 95): `?heartbeat=1` on the debug stream writes an empty message every 15 s. Ingress notices that the
  browser left a quiet stream only on a write. The pages ask for it, the backend does not.
- Patch 7 (task 96), for the WAL of `loki.write`: the replay starts at the saved segment itself (the stock one starts
  after it and loses what was appended to it later), and the writer starts a new segment every 10 minutes if it wrote to
  the current one, so the resent lines stay inside Loki's 1 h out-of-order window.
- journal tests that need journald are not run in CI: only `TestTailer*`.

### WAL of `loki.write` (task 96, decided by the user 2026-12-28)
- Turned on in the pipeline (`wal`, `max_backoff_retries = 0`, `max_segment_age = "96h"`), not by the add-on: outages of
  up to 3 days must be covered. `wal` is experimental in Alloy 1.23.0, so `alloy run` has `--stability.level=experimental`.
- `backup_exclude` keeps `alloy/loki.write.*` (WAL and savepoint together) out of backups: a restored old WAL would only
  replay old lines, and a savepoint without its WAL would make the next replay skip lines.

### Debugger (decided by the user, 2026-12-27; specs 64-69)
A page (`#/debug/<loki.process id>`) records real lines of one `loki.process` on a button and walks them stage by stage
through the step stream of patch 4. Spec: `docs/tasks/64-debugger-page.md`.

- **The backend records, the page reads.** `backend/debug.go` opens `api/v0/web/debug/<id>?steps=1` of the live Alloy
  only between Record and Stop, so steps cost CPU only then, and lines survive a closed browser. The page polls.
- **Memory only:** 16 MiB of source and step messages, the oldest entries leave first. Nothing goes to disk or to the log.
- **One recording at a time.** It ends on Stop, after 30 minutes, on a reload of the stages, at the end of the stream and on
  a stream which is not of steps. The lines stay until Clear, a new recording or a restart of alloy-graph.
- **The stages are a copy** taken at Record from the files Alloy runs, so old lines are shown against what produced them.
  Record is refused when the files are newer than the running Alloy.
- **The backend does not read the stages' results.** It keeps the messages as they are and knows per entry only the last
  stage, `into`, a gap, and the time of the last message. Folding the state and telling dropped lines is the page's
  (`web/src/model/`); the breakpoint is checked in the backend.
- **The page** (`#/debug/<id>`, `web/src/debug.ts`) switches between two views of the same selection and current step:
  A, **Flow** (default), a canvas of the stages over "Came in" and "Went out of this step", and B, **Stepper**, the stage
  tree and the current stage. The choice is kept in `localStorage`; the line list is in both. It polls every second
  while recording, else every 5 s, and reads the messages of the selected lines only. A stage is named by its position
  (`31.2`), also in `#/process/<id>/<position>`, which opens that stage in the editor.
- **The breakpoint** (`backend/breakpoint.go`, task 68) is one condition on a stage: a line reaches it, the line reaching
  it matches, or is dropped there. Alloy is not paused. Coming to a stage is told at each message (by the one of the stage
  before; for the first stage of a `match` by its own). A drop is silence, so it is looked for when the state is asked for,
  when the recording ends and when an entry leaves the ring: no timer. This repeats `nextStage` and `ending` of
  `web/src/model/debug.ts` in Go; change both together. Every recorded line which meets it is marked; the first one begun
  after it was armed is the hit, and it stays readable outside the ring. The expression is never logged.
- **View A lays out without dagre** (`web/src/model/debug-flow.ts`): a chain, left to right, top to bottom under 700 px.
  All chains, also inner ones, share one middle line, so every link is straight; a frame is therefore as high above it as
  below. An open `match` is an `fGroup` behind its cards, with absolute places (no parent ids).
- **View A follows the current card** (`web/src/debug-flow.ts`): a new canvas (component, view, direction) starts at full
  size with the input at its start; after that the view moves only when the current card changes or moves and is outside
  of it, then that card is centred. The place is computed from the model and the canvas transform, so a poll does not move
  a dragged view, and the canvas is `overflow: clip`: a focused card must not scroll it. The library's keyboard feature is off: the cards are tab stops, the arrows are the step keys.
- **The path on the page:** `Source` and one group per rules component before `Input`, built from the `path` of the
  recording. View B takes the chains of all selected lines; view A is a single chain, so it takes that of the current line
  (without a known source: the rules every chain has). There a group is a frame like an open `match`, which cannot be
  chosen or closed. The labels before a rule are the ones after the
  previous step, without `__` behind a source. Steps of the path are named `source` and `<component>#<n>`, which no stage
  position is; `#/rules/<id>/<n>` opens rule `n` in the editor. A line without steps ends as dropped by a rule or, after
  `settleMs`, not arrived.
- **Endings are computed at every poll** (`web/src/model/debug.ts`): a line silent for `settleMs` while recording was
  dropped; one which was silent for less when the recording ended is `incomplete`. A `match` is entered when the line has
  a message from inside it, or was dropped by its first inner stage.
- **Limits:** the pasted lines and older journal lines of the mockups need a replay in a temporary Alloy, not tried.

#### Path of a line (decided by the user, 2026-12-27; specs 70-76; backend in tasks 72 and 73, view B in 74, view A in 75)
Spec: `docs/tasks/70-debug-path.md`. A line is followed from its source through every relabel rule to the stages.

- **Path:** each chain `source -> loki.relabel* -> loki.process`, read from `forward_to` in the files Alloy runs. Sources:
  `loki.source.journal`, `.syslog`, `.api`. Any other component in between or in front ends the path, and the page names it.
- **The rules are replayed in the backend** (`backend/relabel.go`, a port of `relabel` of Prometheus 0.316.0, which the
  sources and `loki.relabel` run). The result of the source rules is checked against `Mapped`, the end of the chain against
  the labels at the input of the steps; a difference is shown, never hidden. It also repeats what each kind of component
  forwards and drops (`ruleSetKind`): the `__` labels, syslog ignoring a drop, the drop for having no labels left.
- **Source streams:** the recorder reads the debug stream of every source of the path, opened before the step stream and
  closed with it, all at once. A stream which is refused or ends is named in `sourceErrors`; the recording goes on. A
  source message is cut at `|;|` only outside its quoted fields.
- **Join** of a source message with its steps: the same instant (nanoseconds, patch 5) and the same line, then the labels,
  then the oldest. No trace id in `loki.Entry`. One entry per source message and chain, listed as soon as either side is
  there (`backend/debug_path.go`). The replayed rules are not kept: `lines/<id>` replays the stored message.
- **A changed path** ends the recording with `reloaded`: at every state request the path is built again from the files and
  the texts of its components are compared.
- **Patch 5:** the three source messages give the forwarded timestamp as `RFC3339Nano`.
- **Ring:** 16 MiB instead of 8, source and step messages together (estimate, not measured).

### Reusable blocks (assembly, chosen by the user, 2026-12-27; specs 77-84 approved by the user)
A block is a named piece of a `loki.process` with parameters, used in several places. The files in `/config` hold a short
`stage.use`; **the add-on expands it into plain stages in the copy Alloy runs**. Alloy is not patched. Not tried yet.
Compared with `declare`, marked copies and a patched Alloy: https://claude.ai/artifact/EJDxpoShtsw2cV57c3DTCM.

```
stage.use "app_log" {                       // in a loki.process or a stage.match
  containers = `{container_name=~"app_(a|b)"}`
  max_lines  = 64
  slot "before_levels" {                    // own stages of this place
    stage.decolorize {}
  }
}
```

- **Definition:** `<config>/blocks/<id>.stages`, stages as Alloy text. `<id>` is `[a-z][a-z0-9_]{0,62}` (the parser takes only
  an identifier as a label). Header lines: `// title: App log`, `// param: <name> <label>`.
  - `"${name}"` of a declared parameter as a whole string is replaced by the value as written in the place (string, number,
    bool). Inside a longer string the value is escaped for where it stands (Alloy string, LogQL quoted string). Other
    `${...}` stay (`stage.replace` uses them).
  - `// if: <name>` above a stage: it exists only when the parameter is given, not empty and not `false`. A parameter is
    optional when every stage holding it has this line; one used only there is a switch.
  - `stage.slot "<name>" {}` marks where a place may put stages of its own (`slot "<name>"`).
- **Values are literals.** A missing or unknown parameter, block or slot is an expansion error. No `stage.use` in a
  definition or a slot; no blocks of relabel rules. A definition that no place uses is not checked. A declared parameter
  must be used.
- **One expander, in Go** (`backend/expand.go`). `alloy-graph expand <config> <out>` makes the running copy in `run.sh`; the
  save uses the same function for validation and the running copy. A file without `stage.use` is copied byte for byte.
  It also returns, per expanded stage, the file and stage it came from: errors of `alloy validate` and the debugger's
  positions are mapped back with it.
- **What Alloy runs is the expanded text**: "stale", the debugger's stages and path, and the dry runs compare with or read
  the expansion.
- **API** (`backend/blocks.go`): `GET /api/pipeline` has `blocks` (`name` is `blocks/<id>.stages`; params with
  `required` and `switch`, slots, stages as positions in `source`, `error`) and, on a `stage.use`, `label` and `slots`.
  `PUT /api/file` takes definitions by that name. `POST /api/expand` takes the body of a save (the list may be empty) and
  returns `files` and `stages` (the origin of every expanded stage), nothing saved. The dry runs expand the component they
  are given, so their step numbers are those of the expanded stages. A symlinked definition cannot be used.
- **The page edits the files as written.** A place is one card with a form of values. The definition has no types of
  parameters: the page takes the input of the stage attribute which `"${name}"` fills as a whole (selector, regex, number,
  bool), else text. A change of a definition changes no
  pipeline file. Detach replaces a place with its expanded text.
  The page asks `POST /api/expand` for one place at a time: its file is sent as a component with that `stage.use` alone,
  so the answer holds its text and stages only. An error in another file of the folder shows on every place. Slots of a
  definition which the file does not have are shown from the definition and written with their first stage.
- **Making a block** is done in the page (`web/src/model/make.ts`). Places are runs of consecutive sibling stages of one
  `loki.process` which align with the selected ones: a stage is alike with the same type, attributes and value shapes
  (only literals may differ), a `stage.match` with at least half of the sample's inner stages. Differing literals are the
  parameters (equal vectors are one), stages some places lack get `// if:`, extra ones are offered as slots. The check is
  `POST /api/expand` with the new definition and one component per place; the page compares the texts by structure.
- **The page of a definition** (`#/block/<id>`, `web/src/definition.ts`) shows the definition as a file of one
  `loki.process` (`model/definition.ts`), so the stage list and forms work on it; their **Apply** and the chain operations
  make a new text in memory (`block-draft.ts`), which `POST /api/block` parses as `GET /api/pipeline` does (nothing read or
  written). One review saves the definition, then the places whose attributes change (a value for a new required parameter,
  without a removed one), and shows the diff of the expansion before and after. Removing a parameter writes one value into
  the definition in place of `"${name}"` and drops its `// if:` lines. **Delete** puts the expansion of every place in its
  text and removes the definition; it is off while there are changes. While a definition has changes, the files cannot be
  changed on other pages, and the other way round.
- **The debugger** shows the expanded stages; steps, positions and the breakpoint are theirs. `GET /api/debug/recording`
  (with the stages) and `GET /api/debug/stages?component=` (before a recording) also give `blocks`, the places as runs of
  sibling stages with title and comment, and `edit`, the written position of every stage whose position differs
  (`backend/debug_blocks.go`; a slot is a level). View A frames a place, view B puts a row above it; neither collapses.
  "Open in editor" (view B) opens the place for a stage of a definition, else the stage itself.
- **Price:** the files of `/config` no longer run in a plain Alloy, so the download also has `expanded/`, the folder as
  Alloy runs it. An add-on older than the blocks does not start with a `stage.use` in the files.
- **Leaving a place out of general rules:** an optional stage of the definition sets the label `log_block`; the general
  `stage.match` selectors add `log_block=""` and the last `stage.label_drop` removes the label. Both are edited once by the
  user; names stay in the exclusion lists until their containers are blocks. A marker label was tried locally with the
  patched Alloy 1.23.0.
- **Not decided:** the syslog lookup table.

### Live debugging of any component (task 89)
The page `#/live/<component id>` (`web/src/live.ts`, model `web/src/model/live.ts`), linked from **In the running Alloy**
when Alloy says `liveDebuggingEnabled`, reads `GET /api/v0/web/debug/<id>` directly, through nginx as it is (a message
arrives in about 0.1 s). The browser keeps the newest messages; the backend takes no part.

### Files
- A component created in the UI gets its own file `<name>.<label>.alloy` (`loki.relabel.syslog.alloy`). This is the smallest
  unit: a file holds whole top-level blocks, `rule` and `stage` live inside their component.
- Existing files are not split or merged. Labels are unique per component name across the folder.
- A save takes a list of files (`PUT /api/file`, `{"files": [{name, base, content}]}`, no `base`: a new file; `{name, base, "delete": true}`: a file to remove) and applies all or
  none: validate the folder with all changes, back up, write in the order of the list, reload, roll everything back on failure.
  A new file is created with a hard link from a temporary file, so an existing one is never overwritten.
- A source that gets new rules is disconnected from the old ones; their component stays in its file, unconnected.
- No component has to come first: each one is valid alone with its required settings, `forward_to = []` included
  (checked with Alloy 1.23.0 `validate` and a load, Windows). Connecting edits only the file of the referring component.
