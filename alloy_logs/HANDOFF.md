# alloy_logs — handoff

## Status
2026-12-30, newest: task 97 `DONE` on `alloy_logs/task31`: the debugger has only the stepper view, the step buttons are
icons (`web/src/icon.ts`). `npm test`, `npm run build`, `tests/test_addon.py` pass; checked in headless Edge with a patched
Alloy and made-up lines, desktop and 390 px (light only). Not released, not on HA: version, `CHANGELOG.md`, push are next,
with the user's approval. No new dependency.

2026-12-28, newest: monitoring of Alloy is **deployed on Home**; `smart-home` commit `06dc196` (**not pushed**).
- Done: pipeline file `60-metrics.alloy` (self metrics, 60 s, keep list, prefix `alloylogs_`), gate entry and relabel rules
  (`site=home`, `device=ha-host`, `service_name=alloy-logs`), `rest.yaml`, Grafana dashboard `home-alloy`. No alerts. No
  add-on code changed. Previous live `vm-relabel.yml` and `rest.yaml`: `%USERPROFILE%\backups\ha\alloy-metrics-20261228\`.
- Verified: `alloy validate`; 59 tests of `smart-home` with `VM_BIN` and `ALLOY_BIN`; local Alloy -> VictoriaMetrics run;
  on HA 42 series with the three labels, none in quarantine or without `site`, 15 components healthy, ready/healthy 200;
  the dashboard rendered in a local Grafana with real data (a few minutes of history).
- Not verified: the dashboard in the Home Grafana itself; panels over a day of data (gaps, restart count, filtered lines).
- SSH add-on was started for the copy and stopped again.
- Seen, not from this work and not touched: `sensor.log_gate_unknown` = 1, source `gatetest` from device `192.168.1.90`.
- Pending approvals: push of either repository. This file is not committed.
- `smart-home/HANDOFF.md` has uncommitted changes of another session: do not commit or overwrite them.
- Next: the user looks at the dashboard; after that nothing remains for this task.

2026-12-28, after the entry below: the two changes are **saved on HA** (user's approval, `save.py`). Verified read-only:
files equal `proposed\`, not stale, 11 components healthy, ready/healthy 200, 0 dropped or retried writes. Copy updated
and committed in `smart-home` (`5063195`, **not pushed**; 34 tests of `test_alloy_configs` pass). Not verified: a live
masked syslog line. `smart-home` `HANDOFF.md` has uncommitted changes that are not from this work. Open: monitoring of
Alloy (undecided). Nothing else remains from this review.

2026-12-28, newest (pipeline, no add-on code): second review of the live pipeline (ready-made components vs
hand-written). The user wants syslog masking and journal `max_age` 96h, no alerts. Both are prepared in
`E:\src\alloy-review\proposed\` (diff `changes.diff`, fresh copy of HA 0.37.0 in `current\`), **not saved on HA**.
- Change: `stage.use "mask_secrets" {}` before the level rules in `30-syslog`; `max_age = "96h"` in `10-journal`;
  one header comment in `00-write`.
- Verified: blocks expanded, `alloy validate` (1.23.0) passes; the new syslog pipeline run locally with three fake UDP
  lines masked `password=` and `token=`. Not verified: journal behaviour with 96h, whether the host journal keeps 96h.
- Save: `python save.py` in that folder (one `PUT /api/file`; read it first), only after the user's approval. Then check
  files equal, components healthy. `smart-home` keeps a copy of these files (`de66c6e`): update it after the save.
- Monitoring of Alloy (`prometheus.exporter.self` -> `scrape` -> `remote_write` to VictoriaMetrics): the user asked what
  it is; answered in chat, not decided. New metrics must be added to the VM gate registry.
- Other ideas, not asked for: per-service `stage.limit` (measure peaks first), `stage.truncate`, ESPHome level rules as
  one regex + template, gate uses `mask_secrets`. The review artifact's "GA only" note is outdated since 0.37.0.

2026-12-28, latest: task 96 `DONE`, 0.37.0 and the WAL are on HA; see "Checks on HA" in the task. Tickets 355 and 356
are closed, the WAL lines are committed in `smart-home` (`9c8a94e`), the old open tasks are closed in the index by the
user's decision. Open: Loki delete requests. No new dependency.
Both repositories pushed with the user's approval. Next: the pipeline copy, see `smart-home` `HANDOFF.md`, first section.

2026-12-28, latest: `alloy-v1.23.0-patch5` is released and add-on **0.37.0** (`601818f`) is **pushed** to `main`. HA not
checked yet: the user has to update the add-on. The 75 minute test with the real values passed. Pending approvals: saving
`wal` to the pipeline on HA, closing tickets 355 and 356, further pushes. Details: the task and "Prompt for next session".

Earlier: the 10 minute segment rotation is in patch 0007 (`ca82f0f`, not pushed), tested; 96 h of segments are
about 30-60 MB (estimate). Delete requests 12 % at about 12:45Z. Waiting: the 75 minute test with the real values
(`C:\temp\alloy96\age-rot.txt`, `age-norot.txt`, about 15:05) and the user's approval of push and merge to `main`.
Details: "Results of the segment rotation" in the task.

Before that, 2026-12-28: task 96 `IN_PROGRESS`: patch 0007 (`PATCH_LEVEL=5`), `alloy run --stability.level=experimental` and
`backup_exclude` of the WAL are committed, **not pushed**, version still 0.36.4. With a local Loki 3.7.11 no line was
lost or doubled over an outage with restarts; details and open checks: "Results" in
`docs/tasks/96-keep-lines-during-loki-outage.md`. No new dependency.

- Decided by the user (spec "Decided by the user"): patch 0007 also rotates the WAL segment every 10 minutes, WAL age
  96 h. Not implemented; comes before the push.
- Next after that: push with the user's approval (from `alloy_logs/task31` it only builds and tests; the binary release needs
  `main`), then `Dockerfile` level and sha256, `CHANGELOG.md`, version, `ARCHITECTURE.md`, `DOCS.md`; estimate the disk
  use of 96 h of segments before the add-on release.
- Loki delete requests: still 4 % on 2026-12-28 11:45Z (cancel period is 1 m, so that is not the cause; no reason
  found). Count again when `processed`.
- Pending approvals: push, release, saving the pipeline to HA, closing tickets 355 and 356.

2026-12-28: the review's pipeline changes (findings 1, 4, 6-10) are **saved on HA** with the user's approval; verified
read-only (files equal, components healthy, audit drops counted, nothing dropped by `loki.write`). No add-on code changed.
Frigate 400: likely `certsync` TLS probe, not proven. Loki outage: with stock 1.23.0 WAL an Alloy restart during the outage
loses the buffered lines (tried locally on Windows). Details and proposals: "Handoff, 2026-12-28 (4)" in
`E:\src\alloy-review\review.md`.

- Same day, later: the lines the new filters drop were deleted from Home Loki (nine requests, counts 0). Frigate TLS
  turned off.
- Task 96 (keep lines while Loki is down) `IN_PROGRESS`: analysis and spec only, `docs/tasks/96-keep-lines-during-loki-outage.md`;
  no code, patch or `run.sh` change. Tickets 355 (this) and 356 (Frigate 400, with Resolution) created, both open.
- Verified: v1.23.0 sources read (patches 0001-0006 apply to a clone); no `"" 400` line in Loki from 11:30:59Z to 11:41Z;
  the nine delete requests were **4 % Complete**, not `processed`. Not verified: anything of patch 7 or of the WAL with a
  real Loki; counting again after the deletes finish.
- Decision: the patch is `0007` (`PATCH_LEVEL=5`), the approved "0004" is taken. To tell the user: the spec proposes to
  keep the whole `loki.write` WAL folder out of add-on backups.
- Pending approvals: push, release, saving the pipeline to HA, closing tickets 355 and 356.

2026-12-28: review findings 1, 4, 6-10 prepared in `E:\src\alloy-review\proposed\` (diff `changes.diff`): `alloy validate`
passes, old and new compared locally on real lines. **Nothing saved to HA**, no add-on code changed. Details and next
steps: "Handoff, 2026-12-28 (3)" in `E:\src\alloy-review\review.md`.

2026-12-28: read-only review of the user's live pipeline and a component reference of Alloy 1.23.0, both outside the
repository: `E:\src\alloy-review\` (`review.md`: findings, the user's decisions, next steps; `current/`: copy of the HA
files; `fetch.py`, `loki.py`), https://claude.ai/artifact/VvNMsoynHV9uNhcM3cFcui. No add-on code changed, nothing saved to
HA, no `docs/tasks/` file. Verified: metrics and Loki queries; `multiline` timeout flush tried on stock Alloy 1.23.0.
No finding is implemented. No blockers.

- Next: see "Prompt for next session". Saving to HA, changes in `smart-home` and pushes need the user's approval.

2026-12-28: task 95 `DONE`: **0.36.4** runs on HA, checked read-only through Ingress: closing quiet live debugging pages
frees their streams within 10 s, no nginx warning or error since the restart. Ticket 354 is closed with the user's approval.

- Next: nothing planned. No blockers.

2026-12-28: **0.36.3** (task 94, pushed, 95ce067) checked on HA read-only, headless Edge through Ingress: **failed** in one
point. No `buffered to a temporary file` and no error while the pages were open (100+ s), but 10 quiet live pages stayed
connected after they and the browser closed: nginx cut them one hour later with `upstream timed out` (9 such lines in
the log, Alloy goroutines 109 -> 129 -> 109). Likely cause, not proven: a quiet stream sends nothing, so Ingress does not
notice that the browser left. SSH to the host refused connections. Ticket 354 open, not updated.

- Next: the user's decision on the fix (proposed: Alloy writes a heartbeat into a quiet debug stream, patch 0003; the
  page and the backend skip it) and on recording the result in ticket 354. No other blockers.

2026-12-28: task 93 `DONE`: **0.36.2** runs on HA, checked in a headless browser through Ingress: the stage and rules
pages show **In the running Alloy** and **Live debugging**. Ticket 353 is closed with the user's approval.

2026-12-28: **0.36.1** runs on HA, checked in a headless browser through Ingress: rates on the lines, the panel with
**In the running Alloy** and live debugging of the journal source work. Ticket 352 waits for the user's approval to close.

- Found: the stage page of a `loki.process` and the page of a `loki.relabel` have neither **In the running Alloy** nor the
  **Live debugging** button; only components that open the side panel of the graph have them. Fix not decided.
- Next: the user's decision on that gap and on ticket 352. Push of this entry needs approval. No blockers.

2026-12-28: task 92 `DONE` (ticket 352, open): **0.36.1** committed, not pushed. On HA 0.36.0 the graph had no rates:
Ingress compressed and held back the streams of Alloy (results in `docs/tasks/92-streams-through-ingress.md`). No new
dependency. Not run on HA.

- Next: push with the user's approval, the user updates, then check the rates and live debugging on HA in a browser
  through Ingress, and close ticket 352 with the user's approval. No blockers.

2026-12-28: release **0.36.0** (tasks 87-91): `addon-check` passed, pushed to `origin/main` with the user's approval. The
Docker image and HA not run yet.

- Next: the user's update, then read-only checks on HA. No blockers.

2026-12-28: task 91 `DONE`, committed, not released: the stock Alloy UI is not reachable, nginx passes to Alloy only
`GET /api/v0/web/`, `/-/ready`, `/-/healthy` and `/metrics`; a new request of `web/` to Alloy needs a path there. Checked
on Windows with the patched Alloy (results in `docs/tasks/91-remove-alloy-ui.md`); the image and HA not run. No new
dependency, version still 0.36.0, its CHANGELOG entry covers 87-91.

- Next: release 0.36.0 (tasks 87-91): push with the user's approval, the user updates, then read-only checks on HA. No
  blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `ARCHITECTURE.md`,
  `HANDOFF.md` (Status) and release 0.36.0 (tasks 87-91) after `docs/tasks/91-remove-alloy-ui.md`: run `addon-check`, ask
  me before pushing, and after I update check it read-only on HA."

2026-12-28: task 90 `DONE`, committed, not released: every line of the pipeline graph shows its rate, from the stream
`api/v0/web/graph`; it needs no `live_debugging` (the spec was wrong on that). `npm test` lists its files by name: add a
new test file there. No new dependency, version still 0.36.0 (results in `docs/tasks/90-graph-line-rates.md`). The image
and HA not run, the user has not seen the page.

- Next: task 91 in a new chat, then release 88-91. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `ARCHITECTURE.md`,
  `HANDOFF.md` (Status) and do `docs/tasks/91-remove-alloy-ui.md`. Do not push without my approval."

2026-12-28: task 89 `DONE`, committed, not released: the page `#/live/<id>`, live debugging of any component (results in
`docs/tasks/89-live-debugging-view.md`). No new dependency, version still 0.36.0. `loki.write` has none in Alloy.

- The user (2026-12-28): first add the rates on every line of our graph, then remove the Alloy UI entirely. Specs
  `docs/tasks/90-graph-line-rates.md` and `91-remove-alloy-ui.md`, `TODO`. HA has no `declare` or `import.*` in its files
  (checked read-only; SSH refused the connection, the ingress API worked), so module internals are not needed.
- Next: task 90 in a new chat, then 91, then release 88-91. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `ARCHITECTURE.md`,
  `HANDOFF.md` (Status) and do `docs/tasks/90-graph-line-rates.md`. Do not push without my approval."

2026-12-28: task 88 `DONE`, committed, not released: the side panel shows what the running Alloy says about a component
(health and its message, arguments in effect, exports, debug info). No new dependency, version still 0.36.0 (results in
`docs/tasks/88-component-details.md`). Passed on Windows; the image and HA not run, the user has not seen the panel.

- Next: task 89 (live debugging of any component) in a new chat; release both after it, or task 88 alone if the user asks.
  No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `ARCHITECTURE.md`,
  `HANDOFF.md` (Status) and do `docs/tasks/89-live-debugging-view.md`. Do not push without my approval."

2026-12-28: task 87 `DONE`, committed, not pushed: **0.36.0** opens on the pipeline page, the Alloy UI is linked at
`/graph` (results in `docs/tasks/87-open-on-our-page.md`). No new dependency. Before removing the Alloy UI (not decided):
tasks 88 (component details) and 89 (live debugging of any component), specs written, `TODO`.

- Next: push with the user's approval, then task 88 in a new chat. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `ARCHITECTURE.md`,
  `HANDOFF.md` (Status) and do `docs/tasks/88-component-details.md`. Do not push without my approval."

2026-12-28: task 86, after the user's update: **0.35.1** runs on HA, the read-only checks passed (results in
`docs/tasks/86-nested-block-in-match.md`). HA has 2 blocks and three `stage.use "keyword_levels"` inside a `stage.match`.
The user checked the page on HA: it works. Ticket 348 is closed with the user's approval. No task is left open, no blockers.

2026-12-28: task 86 `DONE` (ticket 348, open): **0.35.1** pushed to `origin/main` with the user's approval, not run on HA:
a `stage.use` inside a `stage.match` has its definition on the stage page. Checked on Windows (results in
`docs/tasks/86-nested-block-in-match.md`). No new dependency. Next: the user's update, then read-only checks on HA.

2026-12-28: task 85 `DONE`: four blocks proposed in `E:\src\alloy-blocks-85\proposed\` (results in the task file). Nothing
else is written to HA: `mask_secrets` and `keyword_levels` are there as examples (2026-12-28); `join_lines` and
`level_marks` wait for the user. If HA files still equal `example/`, `proposed/` can be saved as it is. Write the changed
files in one save, after reading HA again.

2026-12-28: task 84 `DONE`: **0.35.0** runs on HA (arm64, `+alloylogs.3`); the read-only checks passed (results in
`docs/tasks/84-release-blocks.md`). No new dependency. The user has made no block yet, so blocks, their expansion and
their debugger frames are not verified on HA; the page was not opened in a browser there.

- Next: no task is left in `00-index.md` from this series. Not decided: the syslog lookup table. No blockers.

2026-12-28: task 84 `IN_PROGRESS`: **0.35.0** (reusable blocks, tasks 77-83) is on `origin/main`, merged from `alloy_logs/task31` with
the former `origin/main`, pushed with the user's approval, not run on HA (results in `docs/tasks/84-release-blocks.md`). Fixed on the way: a
`TypeError` of the stage list with an added stage (task 81). Read the console lines of each `check.mjs`, also when it ends.


2026-12-28: task 83 `DONE`, committed, not released: the debugger frames the places of blocks and "Open in editor" goes
to the written stage (`backend/debug_blocks.go`, `GET /api/debug/stages`). No new dependency. Passed on Windows with the
patched Alloy (results in `docs/tasks/83-blocks-debugger.md`); the image and HA not run, the user has not seen the page.

- For task 84: merge `origin/main` first; it has 0.34.0, so the release of the blocks needs a later number. The dry runs
  of the stage page were not looked at in task 83 (the note under task 79).
- Next: task 84. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/84-release-blocks.md`. Do not push without my approval."

2026-12-28: task 82 `DONE`, committed, not released: the page of a definition (`#/block/<id>`, linked from a place and
under the stage list), `POST /api/block`. No new dependency. Passed on Windows (results in
`docs/tasks/82-blocks-edit-definition.md`); the patched Alloy, the image and HA not run, the user has not seen the page.

- For task 83: as noted under task 79. A parameter is made optional by the `// if:` line in a stage's comment; the page has
  no control for it. Merge `origin/main` before task 84; do not release before it.
- Next: task 83. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/83-blocks-debugger.md`. Do not push without my approval."

2026-12-28: task 81 `DONE`, committed, not released: **Make block** under the stage list (`web/src/model/make.ts`,
`web/src/make-block.ts`). No new dependency. Passed on Windows, also on a copy of the files of HA (counts in
`docs/tasks/81-blocks-make.md`); the patched Alloy, the image and HA not run, the user has not seen the panel.

- On the copy one block of the joins covers 25 places only with all slots kept; without them 13. For task 82:
  `definitionText` puts one `// if:` line per own parameter of a stage. For task 83: as noted under task 79. Do not release
  before task 84.
- `origin/main` has 0.34.0 (`687cc80`, 5514/udp, runs on HA), which this branch does not: merge it before task 84.
- Next: task 82. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/82-blocks-edit-definition.md`. Do not push without my approval."

2026-12-28: task 80 `DONE`, committed, not released: **Add stage → Blocks** and a form of the values of a place (fields of
`UseStage` in `web/src/model/stage.ts`). No new dependency. Passed on Windows (results in `docs/tasks/80-blocks-add.md`);
the patched Alloy, the image and HA not run.

- For task 81: `useOrigin` and `blockId` (`model/stage.ts`) make the text of a place. For task 83: as noted under task 79.
  A check which navigates twice to the same hash URL does not reload the page (`80-check` adds `?n=`), and cutting its
  output (`| head`) leaves its nginx and backend on the ports. Do not release before task 84.
- Next: task 81. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/81-blocks-make.md`. Do not push without my approval."

2026-12-28: task 79 `DONE`, committed, not released: the stage list shows a `stage.use` as a card with slots, expanded
stages and Detach (`web/src/model/use.ts`, `web/src/expansions.ts`). No new dependency. Passed on Windows (results in
`docs/tasks/79-blocks-stage-list.md`); the patched Alloy, the image and HA not run.

- For task 80: `UseStage` has no fields yet (`web/src/model/stage.ts`); its panel shows the text. For task 83: the debugger,
  the dry runs and "Open in editor" (`openStage` in `web/src/app.ts`) still count stages as written, not as expanded. Do not
  release before task 84.
- Next: task 80. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/80-blocks-add.md`. Do not push without my approval."

2026-12-28: task 78 `DONE`, committed, not released: the API of the blocks (`backend/blocks.go`; "API" under "Reusable
blocks" of `ARCHITECTURE.md`). No new dependency. Passed on Windows (results in `docs/tasks/78-blocks-backend.md`); the
patched Alloy, the image and HA not run.

- For task 79: the page gets `blocks`, `stage.label`, `stage.slots`; the expanded stages and the error of a place come from
  `POST /api/expand`. Dry run steps of a component with a `stage.use` are numbered by the expanded stages, which the page
  does not know yet. Do not release before task 84.
- Next: task 79. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/79-blocks-stage-list.md`. Do not push without my approval."

2026-12-28: task 77 `DONE`, committed, not released: the expander (`backend/expand.go`: `expand(files, blocks)`,
`readBlocks`, the command `alloy-graph expand`), `run.sh` starts Alloy on the expansion. No new dependency. Passed on
Windows (results in `docs/tasks/77-blocks-expander.md`); the image and HA not run.

- For task 78: saving in the page still copies the files as written, so with a `stage.use` in `/config` it refuses the
  save and the page says "stale". `Expansion.Stages` maps each expanded stage (lines) to its file, line and place. A
  symlink in `blocks/` is not refused yet. Do not release before task 84.
- Next: task 78. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/78-blocks-backend.md`. Do not push without my approval."

2026-12-27: reusable blocks: the user **chose assembly** (`stage.use` in `/config`, expanded by the add-on). "Reusable
blocks" of `ARCHITECTURE.md` and specs 77-84 are rewritten for it and are **approved** by the user. No code, nothing changed on HA.
Assembly itself is not tried.

- The user is moving the rules of a syslog add-on into Alloy: blocks of the user's pipeline are made after that.
- Next: task 77. Not decided: the syslog lookup table. No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/77-blocks-expander.md`. Do not push without my approval."

2026-12-27: reusable blocks, the variant is **not chosen**; specs 77-84 (add-on blocks) are not approved. Compared on a real
piece of the pipeline: https://claude.ai/artifact/EJDxpoShtsw2cV57c3DTCM. New proposal, recommended, not tried: **assembly** -
`/config` holds a short `stage.use "<block>" { values }`, the add-on expands it into the running copy, Alloy is not patched.
If chosen, rewrite specs 77-84 and "Reusable blocks" of `ARCHITECTURE.md`. Correction: `declare` instances can be chained in
series (each filters its own containers); such a config passed `alloy validate`, lines were not run through it.

2026-12-27: reusable blocks: specs `docs/tasks/77`-`84` and `ARCHITECTURE.md` "Reusable blocks" written, **waiting for the
user's approval**. No code, nothing changed on HA.

- Beyond the mockups: a slot is `stage.slot` in the definition; a block of several stages has an end marker; the switch
  "leave out of the general rules" needs two selectors and `label_drop` edited once by the user.
- Next: the user's approval, then task 77. Not decided: the lookup table of syslog rules (no task). No blockers.
- Prompt: "Add-on `alloy_logs` in `E:\src\home-assistant-addons`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
  `ARCHITECTURE.md` (Reusable blocks) and do `docs/tasks/77-blocks-backend.md`. Do not push without my approval."

2026-12-27: reusable blocks, **proposed, not approved, no code** (mockups:
https://claude.ai/artifact/XRZQdvKtcdhB5v49oqqLjp). Recommended: blocks of the add-on over plain stages (a `// block:`
comment, definitions in `/config/blocks/`), not `declare` or a shared `loki.process`. Measured on the HA files: 102 of 151
`stage.match` are level filters (714 of 1535 code lines); 22 join blocks hold 269 of the 351 `journal` stages; masking is
copied twice. Tried locally (patched Alloy 1.23.0, made-up lines): `declare` runs and its inner component has a step
stream; a marker label can replace the two hand-kept exclusion lists of `journal`.

- The user accepted the mockups: they match the process editing page (2026-12-27).
- Next: write the task specs of the blocks and wait for approval. Lookup table of syslog rules: not decided. No blockers.

2026-12-27: task 76 `DONE`: 0.33.0 runs on HA, checked read-only (results in `docs/tasks/76-release-debug-path.md`; not
checked there: rule drops, the `api` source, a busy journal, stage drops against counters on the journal). Spec 70 stays
`IN_PROGRESS` only for task 75: the user's view of views A and B on real lines.

- Next: ask the user for remarks on views A and B; with none, mark 75 and 70 `DONE`. No blockers.

2026-12-27: task 76, `IN_PROGRESS`: 0.33.0 committed and pushed (`main` at `56845bf`). Passed on Windows (results in
`docs/tasks/76-release-debug-path.md`). Not run: image build, arm64, HA.

- Next: the user updates the add-on, then the read-only HA checks of task 76 (the user presses Record
  and Stop). No blockers.

2026-12-27: task 75 committed, not released, `IN_PROGRESS` only because the user has not seen the page: view A of the
debugger begins with the path of a line. Passed on Windows (`75-check`, `67-check`, `68-check`; results in
`docs/tasks/75-debug-path-flow.md`); journal and HA not checked.

- Next: the user looks at views A and B, then task 76 (release 0.33.0). No blockers.

2026-12-27: task 74 `DONE`, committed, not released: view B of the debugger begins with the path of a line (source and
relabel rules), and the list knows lines dropped by a rule or not arrived. Passed on Windows (results in
`docs/tasks/74-debug-path-page.md`); journal and HA not checked; the user has not seen the page yet.

- Next: task 75 (the path in view A). No blockers.

2026-12-27: task 73 `DONE`, committed, not released: the recorder serves the path of a line (`backend/debug_path.go`; results,
the API for tasks 74-75 and the known limits in `docs/tasks/73-debug-path-recorder.md`). Passed on Windows, also against
the patched Alloy with `api` and `syslog`; journal and HA not run.

- Task 71 `DONE`: `alloy-v1.23.0-patch3` is published. `Dockerfile` stays at level 2 until task 76.
- The page of 0.32.0 does not know entries without steps (dropped or not arrived lines): do not release before task 74.
- Next: task 74 (the path in the model and view B). No blockers.

2026-12-27: task 72 `DONE`, committed, not released: the replay of relabel rules (`backend/relabel.go`), equal to the
patched Alloy on Windows for `api` + `loki.relabel` (results in `docs/tasks/72-relabel-replay.md`). `go test ./...` takes
about 5.5 minutes on this PC.

- Task 71 stays `IN_PROGRESS`: checked in this session, the releases and tags end at `alloy-v1.23.0-patch2`. Blocker: the
  user's approval of the push. Tasks 73-75 do not need the release, task 76 does.
- Next: task 73 (recorder: path, source streams, join).

2026-12-27: task 71 (patch 5, nanoseconds in the source messages) committed, **not pushed, release
`alloy-v1.23.0-patch3` not published**: it stays `IN_PROGRESS` until then. Results and what CI still has to check are in
`docs/tasks/71-source-time-patch.md`. Blocker: the user's approval of the push.

- Patched Alloy for Windows with patches 1-5, for tasks 72-75: `C:\temp\task71\alloy\build\alloy.exe` (may be cleaned up).
- Next: push, check that the workflow published the release, mark 71 `DONE`; then task 72. Task 72 needs no release.

2026-12-27: spec `docs/tasks/70-debug-path.md` (relabel replay, path of a line) and tasks 71-76 written and **approved** by the
user without changes; `ARCHITECTURE.md` "Debugger", "Path of a line".

2026-12-27: tasks 69 and 64 `DONE`: 0.32.0 runs on HA, checked read-only (results in
`docs/tasks/69-release-debugger.md`). No blockers. Next: the user's decision on the relabel research below.

2026-12-27: task 68 `DONE`, committed, not released: the breakpoint of the debugger (`backend/breakpoint.go`,
`ARCHITECTURE.md` "Debugger"; results in `docs/tasks/68-debug-breakpoint.md`).

- Passed on Windows: `go vet`, `go test`, `npm test`, `npm run build`, `test_addon.py`, `docs/tasks/68-check/run.sh`
  (`ALLOY=C:\temp\task66\alloy\build\alloy.exe`). Not run again: `66-check`, `67-check`. Not checked: HA, arm64,
  touch, a real phone. The user has not seen the page yet.
- Next: task 69, release 0.32.0: spec `docs/tasks/69-release-debugger.md` approved, in progress.
  The user saw the page (no remarks); 0.32.0 is pushed (`main` 1316ab7).
  Updated on HA and checked, see above.

2026-12-27: task 67 `DONE`, committed, not released: view A (**Flow**, now the default) of the debugger page
(`web/src/debug-flow.ts`, `web/src/model/debug-flow.ts`; `ARCHITECTURE.md` "Debugger").

- Verified on Windows: `go vet`, `go test`, `npm test`, `npm run build`, `test_addon.py`, and `docs/tasks/67-check/run.sh`
  (patched Alloy, made-up lines, behind the CSP, headless Edge, light, dark, 390 px, a chain of 50 stages): no CSP
  violation; the only console message is the `favicon.ico` 404. Not checked: HA, arm64, touch, a real phone.
- View B: a temporary copy of `66-check` with the stepper chosen gave the same behaviour. `66-check` now chooses it itself;
  that one-line edit was not run as committed.
- Beyond the spec: the phone toolbar gives the component a row of its own, and the zoom buttons move to the bottom there
  (no minimap on a phone). Another component opens a new canvas at full size.

2026-12-27: task 66 `DONE`, committed, not released: the debugger page `#/debug/<loki.process id>` with view B.

- Verified on Windows: `go vet`, `go test`, `npm test`, `npm run build`, `test_addon.py`, and `docs/tasks/66-check/run.sh`
  (patched Alloy, made-up lines, behind the CSP, headless Edge, light, dark, 390 px): no CSP violation; the only console
  message is a 404 of `favicon.ico` of the test server. Not checked: HA, arm64, touch, a real phone, the 30-minute end.
- Beyond the spec: on a phone the top bar hides `Debugger` on a component page (its stage page has a link), and the
  component name on the debugger page. `45-check/serve.sh` passes `-alloy-url` to the backend.
- Record answers after about 1 s (Alloy's first flush).
- Patched Alloy for Windows: `C:\temp\task66\alloy\build\alloy.exe` (may be cleaned up; rebuild from `alloy-patches/`
  on the tag, in `collector/`, `CGO_ENABLED=1`, `-tags netgo`). Run the check with `ALLOY=<that file>`.

Before, 0.31.1 (task 63, `DONE`, installed on HA):

- HA checks (read-only): `alloy_build_info` is `v1.23.0+alloylogs.2`, 11 components healthy, 0 dropped entries, no errors
  or panic in the add-on log. `?steps=1` on `loki.process.journal` through ingress, 15 s: 2638 step messages of 246
  entries, no gaps in `n`, no `lost`, nothing but steps; the stock stream next to it had 265 messages and no steps. No
  restart after both streams were closed. A second run in a quiet period got no messages on either stream (journal about
  5 lines a minute).
- Not verified: a reload while traced.
- The add-on was stopped once during the session at the user's request and was running again at the last check.
- Debugger page: spec `docs/tasks/64-debugger-page.md` approved by the user without changes; `ARCHITECTURE.md`
  "Debugger". Task 65, the recorder in the backend (`backend/debug.go`), is `DONE` and committed, not released.
  Verified on Windows against a fake stream only (`go vet`, `go test`, `-race` for its tests, `test_addon.py`).
- Differences of the API from spec 64, in task 65: `oldest` instead of the evicted ids; the stage copy is also compared
  at the first message; `settleMs` comes from the backend.
- Upstream (crash fix of patch 3, the user's part): branch `fix/live-debugging-send-on-closed-channel` in
  `E:\src\alloy-upstream`, PR text in `E:\src\alloy-upstream-pr.md`; no PR, no issue yet. The user signs the commit and the
  CLA and writes the `HUMAN ONLY` sections.
- Pending approvals: none; ask before any push.

Research of relabel debugging and the end-to-end path (2026-12-27, code read only, nothing run; proposed, not approved):
- Sources `journal`, `api` (push), `syslog` publish the exact input of their `relabel_rules` (`Original`) and the result
  (`Mapped`). Recommended: replay the rules in the backend (port of `doRelabel` of `common/relabel`, checked against
  `Mapped` and, in tests, against Alloy); no patch needed. `loki.relabel` in the chain is replayed the same way.
- `loki.source.syslog` ignores the result of the rules: an entry which they `drop` is still forwarded.
- Join of a source entry with its steps: by line and labels only without a patch (the source message has whole seconds).
  Recommended: patch 5, the forwarded timestamp with nanoseconds in the three source messages (`api` now sends the
  client's one, its raw route another `time.Now()`). Not recommended: a trace id in `loki.Entry`.
- A component which changes the line between source and `loki.process` (`secretfilter`, another `loki.process`) ends the
  path. Not measured: cost of the extra source streams on HA.

## Prompt for next session
```
Add-on alloy_logs in E:\src\home-assistant-addons (branch alloy_logs/task31). Read alloy_logs/CLAUDE.md, "Status" of
alloy_logs/HANDOFF.md and "Checks on HA" in alloy_logs/docs/tasks/96-keep-lines-during-loki-outage.md.
State: task 96 is done; add-on 0.37.0 with the WAL runs on HA. Nothing to redo.
Tickets 355 and 356 are closed, smart-home has the loki.write change (9c8a94e). Both repositories are pushed.
The nine Loki delete requests were 27 % on 2026-12-28 14:29Z: check with C:\temp\alloy96\check.py and count the lines
again when processed. After that C:\temp\alloy96 may be deleted.
Reply to me in Russian.
```

## Block editor of selectors and regexes (agreed in chat 2026-12-26; specs 51-58)
- The user's remarks on the page with 49/50: too many inputs; selected parts of a sample cannot be deleted.
- Direction (user): a popup editor for every selector and regex field, the editor kind taken from the field, so that a
  regex is not typed whole by hand (typing in the editor is fine). "Do what the editor can do."
- Proposed, not yet approved as a design: the expression is a chain of readable blocks, added by selecting in a sample
  line or from a searchable list; what is not recognized stays a "regex" block with its text; matches are checked live
  on log lines, with RE2 in the backend; templates for passwords, tokens, JWT, start of a traceback.
- Fields: `selector` of `stage.match` (LogQL: labels and line filters), `expression` of `stage.drop`, `stage.replace`,
  `stage.regex`, `firstline` of `stage.multiline`, `regex` of relabel rules (matches the whole value). `stage.pattern`
  is not a regex.
- Mockup: https://claude.ai/artifact/8bFPXoxuKg6sawy1xcwSpv (source `C:\temp\alloy-editor-mock\selector-editor.html`).
  Rebuilt 2026-12-26 on the block set (version "Block editor"): six field tabs, parses existing values, three presets,
  OTBR stays raw. Its parser read and rewrote all 122 expressions unchanged. Matching is the browser engine, not RE2.
  Accepted by the user (2026-12-26, "such an editor will do").
- No ready editor to embed was found (web search: plain-regex, chenz24/regex-studio (AGPL), VisualRegex, regulex, grex
  (WASM, our CSP would block it), elastic/go-grok as a source of named patterns).
- Count over `E:\src\smart-home\instances\home\logs\alloy` (not compared with HA), by the constructs used, not tried in
  an editor. "now" = only literals, `\d+`, `\S+`, `.*?`; "additions" = also one of words, optional piece, end of line,
  ignore case, `[^x]+`, `\s`, `\w`, `\b`; "text" = the rest.

  | Where | Total | now | additions | text |
  |---|---|---|---|---|
  | `stage.replace` | 63 | 13 | 3 | 47 |
  | `firstline` | 24 | 0 | 0 | 24 |
  | relabel `regex` | 22 | 20 | 2 | 0 |
  | `stage.drop` | 8 | 5 | 2 | 1 |
  | `stage.regex` | 5 | 0 | 1 | 4 |

  `firstline`: the script gave 15 "additions" (`^[^...]`, a negation), moved by hand to "text". Relabel: 9 are IP
  addresses with an unescaped dot, counted as "now". Selectors: 148, all fit the model of task 49, 17 keep a raw line
  regex.
- **Decomposition into blocks** (done 2026-12-26 with a throwaway parser; 122 expressions, 61 distinct; structure only,
  matches not tested): all split into blocks. Flat chain 91, one level of "one of" 17, two levels 11, three levels 3.
  Recommended as raw: 2 (`firstline` of OTBR, a negation spelled out in three levels).
- Blocks: text (with chips for newline, tab, CR, ESC), character run (digits, non-space, space, word, set, all except)
  with a count, any character, start/end/word boundary, one of words, one of variants (nested), optional piece,
  captured piece (plain or named), ignore case; a repeated group occurs once. Presets worth having: "line does not
  start with" (15 `firstline` are only that), exception line (10 `stage.replace`), date and time.
- 9 relabel values are IP addresses with an unescaped dot: the editor must not silently change them.
- **Specs** 51-58 (2026-12-26, approved). No release of 49/50. Kept: the parser of `model/selector.ts` (without its
  words/starts/contains forms) and the reading of live lines; `selector-builder.ts`, the sample-line UI and
  `model/sample.ts` are replaced. Added by the user: the pencil as a suffix inside the field, the `?` there too.
- Read in Alloy v1.23.0 while writing: `stage.replace` replaces only the groups (the mockup replaced a match without
  groups); relabel `regex` is `^(?s:...)$`; there are also `regex` fields in `json`, `logfmt`,
  `structured_metadata` and `skip_regex` in `luhn`.
- **Task 51** (done, 2026-12-26; not released): see `docs/tasks/51-regex-block-model.md`, "As built". `npm test` (147,
  with `ALLOY_CONFIG_DIR`) and `npm run build` passed; no user interface, so nothing to try on HA.
- **Open for the user:** 10 real line filters are `raw` because of `(?i:...)`, a flag for a part of the expression. A
  block for it is not in the spec.
- **Task 52** (done, 2026-12-26; not released): the pencil in `stage.drop` `expression` and relabel `regex` opens the
  window; see `docs/tasks/52-regex-editor-window.md`, "As built". `npm test` (151 passed, 2 skipped without
  `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py` and `52-check` (light, dark, 390 px, keyboard, a save
  through `alloy validate`, no CSP violation; the only console error is a 404 of `favicon.ico` in the test server)
  passed. Not run on HA. The user has not yet given remarks on the screenshots.
- **Task 53** (done, 2026-12-26; not released): the window shows what the expression matches, see
  `docs/tasks/53-editor-matching.md`, "As built". New dependency: none. Passed: `go vet`, `go test`, `npm test` (155,
  2 skipped without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `53-check` (real Alloy, made-up lines,
  no CSP violation), `50-check`, `52-check`. Not run on HA. The user has not yet given remarks on the screenshots.
- Seen on the screenshots: at 900 px height the checked lines are below the fold of the window; scroll to see them.
- **Task 54** (done, 2026-12-26; not released): a piece selected in a checked line becomes a block, see
  `docs/tasks/54-editor-block-from-selection.md`, "As built". New dependency: none. Passed: `npm test` (152, 2 skipped
  without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `54-check`, `52-check`, `53-check`; backend not
  changed. Not run on HA. Not verified: selecting by touch (the user tries it on the phone).
- **Task 55** (done, 2026-12-26; not released): every regex field has the editor, see
  `docs/tasks/55-editor-other-regex-fields.md`, "As built". New dependency: none. Passed: `go vet`, `go test`,
  `npm test` (155, 2 skipped without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `55-check`,
  `52-check`, `53-check`, `54-check`. Not run on HA. The user has not yet given remarks on the screenshots.
- **Task 56** (done, 2026-12-27; not released): the selector of `stage.match` is edited in the same kind of window, see
  `docs/tasks/56-editor-selector.md`, "As built". The builder of task 49 is removed. New dependency: none. Passed:
  `npm test` (155, 2 skipped without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `52-check` to
  `56-check`. Not run on HA. The user has not yet given remarks on the screenshots.
- Screenshots for the user: `C:\temp\alloy56-shots` (and `alloy55-shots`; delete after the review).
- **Next** (new chat):

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md,
ARCHITECTURE.md ("Block editor"), HANDOFF.md ("Status", "Block editor") and
docs/tasks/57-hints-inside-fields.md. Implement task 57, update docs/tasks/00-index.md and HANDOFF.md,
commit, show me screenshots, stop. No release and no push.
```

Release 0.30.0 (tasks 46-48): version commit fed696d, merged and pushed to `origin/main` (1ffac1b)
on 2026-12-26, not run on HA. Next: the user updates the add-on and looks at the page.

Latest: task 45 (the switch to Angular, 0.29.0) is done and in `origin/main` (merge 8696408), see "Task 45". Tasks 46-48 are released in 0.30.0:
see "Task 48", "Task 47", "Task 46" and "Remarks of the user on the Angular page". The rest of this section is older.

2026-12-25. Task 28 (dry run of stages in the page, 0.23.0) is `IN_PROGRESS`: pushed, not run on HA. Readable
stage and rule names (0.22.0) and task 27 are pushed. Task 26 (rules, 0.20.0) is not run on HA either. Next:
the user updates the add-on, runs a dry run of stages and of rules; write duration and peak memory
here. Task 29 (option `live_debugging`, 0.24.0) is on HA and works; then the picking of dry-run lines.

Task 25 (dropped lines on the stage page, 0.19.0) is `IN_PROGRESS`: in `origin/main`, not seen by the user. HA ran 0.18.0 at the
last read and offers an update. Tasks 22-24 wait for the user's remarks too.

HA host (read-only, 2026-12-25): memory 68.7 % used, swap 66 % used; total RAM not read (SSH refused the connection).

## Raw fields scheme: dropped (decided by the user, 2026-12-25)
The user keeps only what the stock live debugging shows. Tasks 30-32 are not done, the line picker included.
- Task 30 was built (`14711a7`, never pushed) and reverted (`3298357`); the version is 0.24.0 again.
- How to read the source fields: `ARCHITECTURE.md`, "Raw source fields". syslog: live debugging of
  `loki.source.syslog.syslog`; journal fields are not shown anywhere.
- `05-journal-raw.alloy` removed from HA (user's request, the add-on's save): `/-/ready` 200, `journal_raw` gone, the
  `journal` source answers.
- Next: task 31 (decided by the user): an own Alloy build with live debugging for journal and push; syslog has it
  (seen on HA 2026-12-25, `Original` with all `__syslog_*`). Spec `docs/tasks/31-patched-alloy.md`, no code yet.

## Task 50: a beginning from a sample line (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/50-variant-from-sample-line.md`, "As built". No new dependency, backend
  unchanged. `45-check/serve.sh` takes `ALLOY_AT` for a real Alloy.
- To tell the user: selecting by touch is not tried; on a phone the `Sample line` field opens the keyboard; any
  change of the stage selection now gives new inputs.
- Screenshots for the user: `C:\temp\alloy50-shots` (delete after the review).
- Next: the user's look, then a release of 49 and 50 (version, `CHANGELOG.md`, push) only on approval. In a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 50", "Task 49") and ARCHITECTURE.md ("Angular front end"). Tasks 49 and 50 are done and not released.
My remarks after looking at the page: <remarks>. Propose first; no release and no push without approval.
```

## Task 49: selector builder of stage.match (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/49-selector-builder.md`, "As built". No new dependency, backend unchanged.
- To tell the user: no pattern filters (Alloy refuses them); a selector with `or` is text only; **is one of** with one
  value reopens as `=~`; 71 real selectors read as "starts with", 17 stay a regex (`^a|^b` and unanchored ones).
- Screenshots for the user: `C:\temp\alloy49-shots` (delete after the review).
- Next: the user's look, then task 50. No release and no push without approval. In a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 49"), ARCHITECTURE.md ("Angular front end") and docs/tasks/50-variant-from-sample-line.md. Implement task 50,
update docs/tasks/00-index.md and HANDOFF.md, commit, show me screenshots, stop. No release and no push without approval.
```

## Tasks 49, 50: selector builder (specs written, 2026-12-26, no code)
- The user asked for an editor of `stage.match` selectors and picked "a variant from a sample line". Mockup:
  https://claude.ai/artifact/8xwhXXFeKCansGMdgv8NUi (hand-drawn; controls not tried by hand).
- A count over the user's local configs (148 selectors, not compared with HA: SSH refused): all fit the model
  (label conditions + line filters); 51 are labels only, 9 words, 81 start-of-line regexes, 7 other regexes.
## Task 48: the other forms in Angular Material (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/48-other-forms-look.md`, "As built".
- To tell the user: `forward_to` is a drop-down with ticks, not a column of checkboxes; nested blocks have no groups;
  `Form | Code` keeps its place, empty, while input is unsaved.
- Screenshots for the user: `C:\temp\alloy48-shots` (delete after the review; `C:\temp\alloy47-shots` too).
- Next: the user's look at the whole page, then a release (version, `CHANGELOG.md`, push) only on approval. No task
  is left in the index for this work. In a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 48", "Task 47", "Task 46") and ARCHITECTURE.md ("Angular front end"). Tasks 46-48 are done and not released.
My remarks after looking at the page: <remarks>. Propose first; no release and no push without approval.
```

## Task 47: stage forms in Angular Material (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/47-stage-forms-look.md`, "As built". No new dependency, backend unchanged.
- To tell the user: `Delete` is under the form, not in the footer; the graph and the rules list keep the small `?`;
  the rules page already has chips and toggles.
- Screenshots for the user: `C:\temp\alloy47-shots` (delete after the review).
- Task 48 is done, see "Task 48". The prompt it was started with:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 47"), ARCHITECTURE.md ("Angular front end") and docs/tasks/48-other-forms-look.md. Implement task 48, update
docs/tasks/00-index.md and HANDOFF.md, commit, show me screenshots, stop. No release and no push without approval.
```

## Task 46: stage list as cards, no tree mode (done, 2026-12-26; not released)
- One list in file order; a card is the type and the comment (cut, whole in the tooltip); each `match` opens by its arrow.
  `web/src/model/sections.ts` and its test are deleted. `DOCS.md` follows. No new dependency, backend unchanged.
- Run on Windows: `web` 111 tests and build, `tests/test_addon.py`, `docs/tasks/43-check` in headless Edge (light, dark,
  390 px; long comment cut, no sideways scrolling, no CSP violation; 404 of `favicon.ico` and the expected 409 only).
  Not verified: on HA, touch, a screen reader.
- To tell the user: `drops lines` on a dropping `match` (chosen by Claude); arrows of matches without a comment have the
  same name for a screen reader.
## Remarks of the user on the Angular page: decided, specs written (2026-12-26, no code yet)
- Specs: `docs/tasks/46-stage-list-cards.md`, `47-stage-forms-look.md`, `48-other-forms-look.md` (all `TODO`).
- Decided: no tree mode (the switch and the rail go; each `match` still opens by its arrow, several at once); a card is
  the type and under it the comment, cut, whole in the tooltip, no code and no generated phrases; section headers go;
  forms after `twinkly_garland` task 09; lists are typed as chips; `true`/`false` settings are toggles.
- Mockup (cards and `stage.drop` form, drawn by hand, not Material, not checked in a browser):
  https://claude.ai/artifact/UxwKUJnQhuakDJ7eDEjSKf. It still shows the section headers, which are dropped.
- Told to the user: two `match` cards without a comment look the same until opened.
- Chosen by Claude, to tell the user with the screenshots of 46: `drops lines` on the right of a dropping `match`.
- Task 46 is done, see "Task 46". No push, no release without approval.

## Task 45: switch to Angular, React removed (done, 2026-12-26; 0.29.0, pushed to `origin/main`, runs on HA)
- Built and checked: `docs/tasks/45-switch-to-angular.md`, "As built". `ui/` is gone; the model is in `web/src/model/`.
  New dependency: `@types/node` 26.6.12 (dev), the one `ui/` had.
- Next: the user reviews the whole page. To tell them: no dry runs and no dragging of stages; Copy and Delete of a rule
  are in its panel; Settings are in the top bar.
- Risk: HA builds the image on the host, short of memory. The build peaks at 0.8 GB on Windows (React: 0.2 GB). If the
  update fails there, this is the first thing to check; a CI-built image (`image:` in `config.yaml`) would avoid it.
- On HA (read-only, 2026-12-26): the image built, 0.29.0 started, 11 components healthy, add-on memory 152 MB. Through
  ingress in headless Edge: graph, the four `loki.process` pages (`journal`: 47 rows, 356 expanded), the three rules
  pages, a stage panel; no CSP violation, only the `favicon.ico` 404.
- Seen there, not a defect of the switch: a row of `stage.drop` or `stage.limit` shows setting names only; the line rate
  jumps between 0 and 5/s (5 s windows, bursty traffic).
- Not verified: saving and a real Alloy reload, touch, a screen reader.
- Local review page: `sh docs/tasks/45-check/serve.sh <config folder> <empty work folder>` after `npm run build` in
  `web/`. Servers of `40-check` from an earlier session also still run (`C:/temp/alloy40`).
- Open: the legend covers much of a phone screen; no `favicon.ico`; the component id is cut on a phone.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, HANDOFF.md ("Task 45") and
ARCHITECTURE.md ("Angular front end"). Here are my remarks on the Angular page: ... Do not push without approval.
```

## Task 44: rules page in Angular (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/44-angular-rules-page.md`, "As built". No new dependency; released add-on
  unchanged. Not seen by the user. Every page of React is now ported, except the dry runs (dropped by decision).
- To tell the user at the review: Copy and Delete of a rule are in its panel, not on its tile; Settings are in the top bar.
- Remaining: the switch and removal of React (**no spec yet**; what it needs is under "Task 43").
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 44" and "Task 43"). Write the spec of the switch to the Angular page and the removal of React
(new-task) and do it. I review the whole page after it. Do not push without approval.
```

## Task 43: stage page in Angular (done, 2026-12-26; not released)
- Task 37 (`ui/src/model/sections.ts`) and task 43: what was built and checked is in their "As built". No new
  dependency; released add-on unchanged. Not seen by the user.
- To tell the user at the review: no move of a stage into or out of a `match` (the React page drags it); the component
  id is cut on a phone.
- Remaining: rules page, switch and removal of React (**no specs yet**). The switch needs: the model, logo and Roboto
  beside `web/` in the image, the nginx lines of `ARCHITECTURE.md`, moving `ui/src/model/` if `ui/` goes.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 43"). Write the spec of the Angular rules page (new-task) and do it. The port goes on to the removal of
React without reviews between the tasks. Do not push without approval.
```

## Task 42: add, connect, disconnect, delete (done, 2026-12-26; not released)
- Built and checked: `docs/tasks/42-angular-add-connect-delete.md`, "As built" (one deviation: `INPUTS.ports`). No new
  dependency; released add-on unchanged.
- Remaining: stage page, rules page, switch and removal of React. **No specs yet**: the next session writes the spec of
  the stage page (task 37, stage sections model, is still `TODO` and the page builds on it) and then does it.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 42") and alloy_logs/docs/tasks/37-stage-sections-model.md. Do task 37, then write the spec of the
Angular stage page (new-task) and do it. The port goes on to the removal of React without reviews between the tasks.
Do not push without approval.
```

## Task 41: component forms and saving in Angular (done, 2026-12-26; not released)
- The user saw the page of task 40: no remarks. They want the whole port up to the removal of React and review it then.
- Built and checked: `docs/tasks/41-angular-forms-save.md`, "As built". New dependency of `web/`: `@angular/forms`
  22.3.4. Released add-on unchanged.
- Remaining: 42 (spec written), stage page, rules page, switch and removal of React (no specs yet). The switched add-on
  has no dry runs until debugging is designed anew.
- Servers of the `40-check` of an earlier session may still run (`C:/temp/alloy40`, ports 12400-12401).
- Open: the legend covers much of a phone screen; no `favicon.ico`.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 41") and do alloy_logs/docs/tasks/42-angular-add-connect-delete.md. The port goes on to the removal of
React without reviews between the tasks. Do not push without approval.
```

## Task 40: pipeline page in Angular, read-only (done 2026-12-26)
- Details and what was verified: `docs/tasks/40-angular-pipeline-page.md`, "As built". Released add-on unchanged.
- New dependencies of `web/`: `@foblex/flow` 19.5.0, `@dagrejs/dagre` 3.1.5.
- See it: `npm run build` in `web/`, then `docs/tasks/40-check/serve.sh "" C:/temp/<folder>`, page
  `http://127.0.0.1:12400/pipeline/`.
- Open: the legend covers a card in left-to-right and much of a phone screen (open, no decision); no `favicon.ico`.
## Task 39: spike of the component graph (done, 2026-12-26)
- The user chose `@foblex/flow` with the look of `docs/tasks/39-spike/foblex/look/` (`ARCHITECTURE.md`, "Component
  graph"; the spec of task 40 says the same). Comparison and other variants: `39-spike/foblex/README.md`.
- Verified on Windows: `check.mjs` in headless Edge through nginx with the CSP, a made-up config of 10 components, light
  and dark. Not verified: touch, pinch, a screen reader, the Docker build, HA ingress.
- Open: in left-to-right the expanded legend covers the lower left card (the user was told, no decision). Report the
  static `style` attributes to `ngx-vflow` or `@foblex/flow` upstream (needs the user's word).
- Commits of the spike are on `alloy_logs/task31`, not pushed.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 39") and do alloy_logs/docs/tasks/40-angular-pipeline-page.md. Do not push without approval.
```

## Task 38: Angular skeleton (done, 2026-12-26; not released, not run on HA)
- `web/`: top bar, Download with a tooltip, the component names from `api/pipeline`. The released page, `Dockerfile`,
  `nginx.conf` and the version are unchanged. Versions, CSP and nginx lines: `ARCHITECTURE.md`, "Angular front end".
- Verified on Windows: `web` build; `ui` 111 tests and build; `tests/test_addon.py`; headless Edge through nginx
  1.31.11 (Windows) with those lines, the backend and a copy of the smart-home configs: light and dark, first load and
  reload, no CSP violation, Download works, a new nonce each time. Without the nonce the browser reports violations.
  The only console error was the missing `favicon.ico`.
- Not verified: nginx of Debian, the Docker build (`npm ci` of `web/` on arm64), HA ingress. npm 11 did not run the
  install scripts of `esbuild`, `lmdb`, `msgpackr-extract` here; the build works without them.
- Next: task 37 or 39 (independent), each in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 38") and do alloy_logs/docs/tasks/39-angular-graph-spike.md. Do not push without approval.
```

## Design of the stage page (2026-12-26, mockups only, no code)
- The user: design the `loki.process` page first, without the dry runs; debugging is to be designed separately, maybe
  differently. The released dry runs stay as they are.
- Mockups are a Design artifact (not in the repo). Chosen: **A2** (list with sections, form on the right, `match`
  collapses) and, second, **A3** (all expanded, a branch rail on the left). Not chosen for now: B2, B3, C, D.
- Refined 2026-12-26, not yet seen by the user. A3 is now the expanded mode of A2 (switch Collapsed/Expanded, same
  rows, sections and form, plus the branch rail).
- Sections come from what blocks write, not from comments. A section is a run of top-level blocks whose label sets
  overlap (a `match` counts the union of its stages). Blocks writing no label form "Changes the line"; `label_drop` is
  its own section "Removes". A comment stays a note of a block, shown in the form only.
- A collapsed `match` shows its result: `name = value` for a constant, `name ← source` for a computed value,
  "changes the line" when it also rewrites the line, and the number of stages.
- The user chose A3 and, on 2026-12-26, to move the whole page to Angular without the dry runs: `ARCHITECTURE.md`,
  "Angular front end". Specs 37-39 are written. Not designed: adding stages in the list.
- Next step: "Task 38" above.

## Task 36: sample dry run, before and after (0.28.0, pushed 2026-12-25, not run on HA)
- HA, 2026-12-25 (read-only): 0.27.0 installed, 0.28.0 offered. **Run all** there: 19 and 50 lines, 20 prefixes, 24 s,
  peak 194 MiB (task 35, "On HA"). Not the `journal` pipeline by its size; **Compare** not run.
- `IN_PROGRESS` only for the HA check. Details and what was verified: `docs/tasks/36-sample-run-compare.md`, "As built".
  No new dependency. Tasks 34-36 are pushed.
- To the user: update to 0.28.0, capture 50 `journal` lines, **Run all** (write duration and peak
  memory into task 35), change a late stage, **Compare** (duration into task 36). No further task is planned before that.
- After it: the live feed on the pages of the sources (decided 2026-12-25, not specified yet).

Next-session prompt (after the user has tried 0.28.0):

    Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Sample dry run") and
    HANDOFF.md ("Task 36"). I ran Run all and Compare on HA: <duration, peak memory, remarks>. Write the numbers into
    docs/tasks/35-sample-run-ui.md and 36-sample-run-compare.md and propose what to do next. Do not change Home Assistant
    and do not push without approval.

## Task 35: sample dry run, page (0.27.0, pushed 2026-12-25, not run on HA)
- `IN_PROGRESS` only for the HA check. Details and what was verified: `docs/tasks/35-sample-run-ui.md`, "As built".
  `npm test` (109), `npm run build`, `tests/test_addon.py` pass. No new dependency; backend unchanged.
- To the user, tasks 34 and 35 are pushed: update, capture 50 `journal` lines, **Run all**; write the
  duration and peak memory into task 35 and confirm or change the batch of 5 of task 34.
- Open, proposed to the user: the first stage inside a `stage.match` counts as changed because of extracted values that
  Alloy adds there (`backend/dryrun_sample.go` and `stageViews`; the one-line run shows it too).

## Task 34: sample dry run, backend (done, 2026-12-25; pushed, not run on HA)
- `backend/dryrun_sample.go`, API and behaviour in `docs/tasks/34-sample-run-backend.md`, "As built". No new
  dependency, no version change. `go vet`, `go test` (with the local Alloy 1.23.0) and `tests/test_addon.py` pass.
- By hand: 50 made-up lines through `journal`: 243 prefixes, 269 s, peak 229 MiB (Windows).
- Not verified: the Linux memory guards, HA, the duration on HA (the job limit is 10 minutes), requests through nginx.
- Next: task 35 (page, 0.27.0). No blockers.

## Task 33: spike of the sample dry run (done, 2026-12-25)
- Result and proposed design in `docs/tasks/33-sample-run-spike.md`; harness `docs/tasks/33-spike/`. No add-on code changed.
- 50 lines through the real `journal` pipeline work: 148 s, peak 288 MiB (Windows), 241 prefixes, over `maxRuns` 150 and
  the 120 s limit of today. 0 differences against lines run alone (2 lines). `stage.multiline` joins lines.
- HA runs 0.26.0 (read-only check, 2026-12-25). HA host not measured.
- Specs written (2026-12-25) from the recommended design: tasks 34 (backend), 35 (page, 0.27.0), 36 (comparison,
  0.28.0); `ARCHITECTURE.md`, "Sample dry run". The user's own changes to the design were not given (the prompt had only
  a placeholder). No new dependency, no code.
- Choices made in the specs, open to the user's remarks: batch of 5 prefixes above 10 lines; limits 600 prefixes, 10 min;
  a job nobody polls for 60 s is cancelled; the comparison is against the last finished run.
## Earlier prompt of task 33 (done)

    Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Dry run",
    "Captured lines"), HANDOFF.md ("Task 33") and docs/tasks/33-sample-run-spike.md ("Result"). Write the task specs for
    the sample dry run as recommended there, then stop. My changes to the design: ... Do not change Home Assistant and do
    not push without approval.

## Task 32: capture lines (0.26.0, pushed, not run on HA, 2026-12-25)
- Built as in `docs/tasks/32-capture-lines.md`. No new dependency, backend unchanged.
- Verified (Windows): `npm test` (106), `npm run build`, `tests/test_addon.py`; headless Edge behind the CSP (a Python
  proxy instead of nginx) with a local Alloy 1.23.0 and syslog: capture and dry run on a stage and a rules page, 420 px.
  Not run: journal and push streams of the patched build (parser tested on texts only), nginx, Docker image, HA.
- Next: the user tries it on HA (journal and push lines; duration and memory of a dry run); then task 33 (spike). The dry runs of tasks 26 and 28
  are still not confirmed on HA.

Next-session prompt:

    Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Captured lines"),
    HANDOFF.md ("Task 32") and docs/tasks/33-sample-run-spike.md. Do the spike of task 33. Do not change Home Assistant
    and do not push without approval.

## Task 31 (done, 2026-12-25)
- 0.25.0 runs on HA (`v1.23.0+alloylogs.1`); no warnings or errors in the last 200 log lines.
- Live debugging on HA: journal and syslog show `Mapped` and `Original` with the source fields (read-only check); push
  confirmed by the user, who sees the data for every source.
- Upstream PR to `grafana/alloy` (to drop the own build later): only on the user's go-ahead.
- Design of live debugging in the add-on UI: approved, see task 32.

## Task 29
- Option `live_debugging`, on by default (0.24.0), approved by the user. Verified (Windows): `tests/test_addon.py`, `go vet`,
  `go test`, `alloy validate` of the generated blocks. Not run: Docker image build, HA. UI not changed.
- HA (2026-12-25): the user updated to 0.24.0 (option on); the hand-added block is removed from `00-write.alloy` with the
  add-on's save, `/-/ready` 200. Next: the user restarts the add-on (only a start generates the block), then check the
  stream of `loki.process.syslog`.
- Docs of `loki.source.journal`: `__journal_*` labels are dropped before `forward_to`, so a `loki.relabel` in the chain
  does not see them.

## Raw journal source (on HA, approved as a trial, 2026-12-25)
- `05-journal-raw.alloy`: a second `loki.source.journal` "journal_raw", `labelmap` of `__journal_(.*)` to `raw_$1`, into
  `loki.process.journal_raw` with no outputs. Verified on HA: saved, `/-/ready` 200, live debugging shows the `raw_*` labels.
  Add-on memory before: 61 MiB (one reading, right after a restart).
- Removed from HA on 2026-12-25 at the user's request.

## Picking real lines for the dry run (request of the user, 2026-12-25; dropped, see "Raw fields scheme")
- Stages page: the lines come from the live debugging `IN` stream of the component of the card; earlier rules and stages are
  already applied. The source is shown, not chosen; dynamic filters; at most 50 lines; click a line, then Run.
- Rules page: proposed `journalctl` in the add-on (all `__journal_*` fields, history), not approved yet. A `loki.relabel`
  used only through `relabel_rules` has no live debugging data.
- Done on HA (approved): `livedebugging { enabled = true }` appended to `00-write.alloy` with the add-on's save; `/-/ready`
  200, the stream of `loki.process.syslog` answers and carries data (it was 500 before).
- The header of `00-write.alloy` names a test outside this repository: a copy of the config kept elsewhere lacks the block.

## Task 27
- `backend/dryrun_stages.go` and its test; `dryrun.go`: `start` under a lock held by the caller, the reader gets `tempAlloy`;
  `proxy_read_timeout 150s`. No new dependency. Decisions: see "As built" in the task file.
- Real `journal` pipeline, one line that enters 5 matches at the top (Windows, peak working set / duration):
  batch 5: 191 MiB / 42 s; batch 10: 248 MiB / 27 s (chosen); batch 20: 328 MiB / 21 s. Without `GOMEMLIMIT`: 197, 243,
  307 MiB, same times; 256 MiB stays as a guard. 9 runs of Alloy at batch 10. Another session ran Alloy on this PC
  at times, so single peak values may be off.
- Verified (Windows, Alloy 1.23.0): `go vet` (also `GOOS=linux`), `go test`, `tests/test_addon.py`; on the real pipeline the
  masking, the jobhunt block, the labels and the audit drop. `?token=abc` stays: rule 3 masks values of 6+ characters.
  Not run: Linux, nginx, Docker image build, HA (slower there, the duration is unknown).
- For task 28: at least one label is required; a run takes tens of seconds, the page must show that it is working.

## Modules (question of the user, 2026-12-25, not designed)
The user asked to reuse blocks (credential masking) as modules and finds the `journal` pipeline big. Answered: a shared
`loki.process` in front works today; `declare` custom components give separate outputs, not run here; the pages do not show
or edit `declare`. A task only if the user asks.

## Task 28
- Verified (Windows): `npm test` (101), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: a refused run, saved and pending stages, a dropped line, `match`, 420 px wide, and the
  real `journal` pipeline (352 cards, 27 s). Found and fixed: each run of Alloy stamped the line anew
  (`use_incoming_timestamp`). Not run: nginx, Docker image build, HA, Firefox, touch, a screen reader.

## Task 27
- `backend/dryrun_stages.go` and its test; `dryrun.go`: `start` under a lock held by the caller, the reader gets `tempAlloy`;
  `proxy_read_timeout 150s`. No new dependency. Decisions: see "As built" in the task file.
- Real `journal` pipeline, one line that enters 5 matches at the top (Windows, peak working set / duration):
  batch 5: 191 MiB / 42 s; batch 10: 248 MiB / 27 s (chosen); batch 20: 328 MiB / 21 s. Without `GOMEMLIMIT`: 197, 243,
  307 MiB, same times; 256 MiB stays as a guard. 9 runs of Alloy at batch 10. Another session ran Alloy on this PC
  at times, so single peak values may be off.
- Verified (Windows, Alloy 1.23.0): `go vet` (also `GOOS=linux`), `go test`, `tests/test_addon.py`; on the real pipeline the
  masking, the jobhunt block, the labels and the audit drop. `?token=abc` stays: rule 3 masks values of 6+ characters.
  Not run: Linux, nginx, Docker image build, HA (slower there, the duration is unknown).
- For task 28: at least one label is required; a run takes tens of seconds, the page must show that it is working.

## Modules (question of the user, 2026-12-25, not designed)
The user asked to reuse blocks (credential masking) as modules and finds the `journal` pipeline big. Answered: a shared
`loki.process` in front works today; `declare` custom components give separate outputs, not run here; the pages do not show
or edit `declare`. A task only if the user asks.

## Readable stage names (request of the user, 2026-12-25, proposed, not approved)
A stage card shows the type name (`Replace`, `Static labels`), not `stage.replace`; the same for similar places. Today the
title is `get title()` in `ui/src/model/stage.ts`; component cards already have names (`model/component.ts`).

## Task 26
- `backend/dryrun.go` (runner for tasks 27, 28: `dryRunner.run(ctx, config, read)`), `dryrun_rules.go`, `dryrun_linux.go`
  (`Pdeathsig`); UI `model/dryrun.ts`, `useDryRun.ts`, `DryRun.tsx`. No new dependency.
- Decisions: refused below 300 MiB `MemAvailable` (flag `-dryrun-min-mem`), `GOMEMLIMIT` 256 MiB, 30 s; the temporary Alloy
  gets only `PATH`, `HOME`, `HOSTNAME`, temp folders, `LOKI_URL`, `JOURNAL_PATH`.
- Verified (Windows): `go vet` (also `GOOS=linux`), `go test` with a run against Alloy 1.23.0, `npm test` (97),
  `npm run build`, `tests/test_addon.py`; headless Edge behind the CSP: saved, changed and unsaved rules, a drop, 420 px wide.
  Not run: `oom_score_adj`, `/proc/meminfo`, `VmHWM` and `Pdeathsig` on Linux, nginx, Docker image build, HA.

## Task 25
- `dropReason`/`dropsByReason` in `model/stage.ts`, `parseReasons` in `model/metrics.ts`, `StageGraph.tsx` reads `/metrics`.
- Verified (Windows): `npm test` (92), `npm run build`, `tests/test_addon.py`; headless Edge behind the CSP against a local
  Alloy 1.23.0 that dropped lines, also 420 px wide. Not run: `go vet`/`go test` (backend unchanged), Docker image, HA.

## Experiment: dry run of stages and rules (2026-12-25, not designed, no code in the repo)
- Stages: a temporary second Alloy with `loki.source.api` on localhost that forwards to one `loki.process` per prefix of the
  stages (0..N); the results are read from `/api/v0/web/debug/loki.process.sN?sampleProb=1` (needs `livedebugging`).
  41 stages of the real `journal` pipeline: 816 KiB of config, ready in 5.5 s, all 42 results 1 s after the push, about
  410 MiB RSS (the rules run alone: about 125 MiB).
- Rules: one `discovery.relabel` per prefix with the input labels as its target, `__*` labels too; the result is in
  `exports.output` of the component API. 16 rules: ready in 0.5 s. No log line is needed.
- Not tried: a line that a stage drops (expected: no `[OUT]` of that prefix), `multiline`, `limit`, `sampling`, `geoip`,
  timestamps, Linux, the HA host (its free memory and speed are unknown), running next to the live Alloy in the add-on.
- Alloy 1.23.0 on Windows often wrote no log to stderr when started from a script; live debugging did not depend on it.

## Tasks 23 and 24
- Facts: the stage sources of Alloy v1.23.0. `DecimalField`, `NumberListField`, `check` and `slots` in `model/stage.ts`;
  `Added.children` in `model/draft.ts`; `backend/pipeline.go` keeps the rules of `stage.truncate`.
- Verified (Windows): `npm test` (90), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`, addon-check; `alloy validate`
  of the 20 forms of task 23 and a load of all of them but `geoip` (no database); headless Edge behind the CSP against a local
  Alloy 1.23.0: 19 stages added and saved, a saved `limit` changed, `metrics` and `truncate` added, changed before the save,
  blocks added and removed after it. Not run: nginx, Docker image build, HA, Firefox, touch, a screen reader.
- The tile of a stage without a summary argument lists its attribute names (as before).

2026-12-25. Task 22 (stage forms, part 1, 0.16.0) is `IN_PROGRESS`: committed, not pushed, not seen by the user.

## Task 22
- `fields` for 9 stage types in `model/stage.ts`, `NewStage.tsx`, `MapInput.tsx` (every map field, also of the sources);
  `templates.ts` is gone. A list or map with one item per line stays so.
- Verified (Windows): `npm test` (86), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: the nine forms open clean, save of `replace` and of a map row, Code and back, a new stage
  of each type and `empty` saved and loaded, `match` with `drop` and inner stages is refused (file unchanged). Not run: nginx,
  Docker image build, HA, Firefox, touch, a screen reader.
- Left: forms for the other 22 types (a later task; `sampling` and `limit` need a fractional number field).

2026-12-25. Task 21 (a click opens the form, 0.15.0) is `IN_PROGRESS`: on HA, waiting for the user's remarks on the forms.
0.15.0 on HA (read-only, 2026-12-25): started, `editable` true, `stale` false, 10 components healthy, one known nginx buffering
warning (last 400 log lines). The forms were not opened on HA.
Task 19 (source forms, 0.14.0) is `IN_PROGRESS`: on HA, the user's remark became task 21. Task 20 (replace syslog-ng) is
`TODO`, low priority.
Task 16 (0.13.0) is `IN_PROGRESS`: pushed, not seen by the user (as task 18).

## Task 21
- 0.15.0, pushed. A click on a block opens its form (`showForm` in `App.tsx`); Code and Delete are in the form
  panel; Processor: the header button is **Settings**; Label Rules: no header button.
- Verified (Windows): `npm test` (80), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: every click path, Code and back, Delete up to the diff, unsaved input; no console errors.
  Not run: nginx, Docker image build, HA.
- Seen, not changed: the card's hint stays over the form until the pointer moves.
- 0.14.0 on HA (read-only, 2026-12-25): started, `editable` true, `stale` false, 10 components healthy, no new warnings.
  The forms were not opened on HA.

## Task 19
- `model/clientSettings.ts`, `serverSettings.ts`, `sourceSettings.ts` (replace `sharedDocs.ts`); `TargetsField`,
  `Field.options`/`multiline`; component `warn`.
- No field: secrets, PEM text, `http_headers`, `proxy_connect_header`, `claims`, deprecated `refresh_interval` of
  `loki.source.docker`, experimental syslog options.
- Verified (Windows): `npm test` (80), `tsc`, `npm run build`; every field of every creatable type filled, `alloy validate` and
  load with 1.23.0 (no OAuth token was fetched, no Docker daemon); headless Edge behind the CSP: the seven source forms saved.
  Not run: nginx, Docker image build, HA, Firefox, touch, a screen reader; editing a saved file of the new types.
- `alloy validate` accepts what a load rejects: `raw` syslog, `oauth2` without a secret, a client CA without
  `client_auth_type`. The save then rolls back.
- Open (asked the user): publish a gRPC port; Docker access (`docker_api`, needs protection mode off).

## Task 16
- `Wiring.remove` (changes and what gets disconnected, or a refusal), `ByteText.withoutBlock` in `model/splice.ts`,
  `ChangePanel.tsx` (was `WirePanel.tsx`), `FileChange` without content = removal; backend `{"delete": true}` in `change.go`.
- Decided with the user: a file with a separate comment stays; a use that is not an item of a declared attribute refuses the
  whole removal. References from unlabelled blocks are not listed by the backend; `alloy validate` rejects such a save.
- Verified (Windows): `npm test` (77), `tsc`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind
  the CSP against a local Alloy 1.23.0: refusal for `array.concat`, delete of taken rules (file removed), delete of a connected
  processor (file stays). Console 404s: favicon, `/metrics` and the Alloy API of the test proxy. Not run: nginx, Docker image
  build, HA, Firefox, touch, a screen reader.
- `alloy validate` 1.23.0 rejects a folder that uses the deprecated `concat`, so no save works on such files.

## Before task 16
2026-12-25. Task 18 (connections, 0.12.0) is `IN_PROGRESS`: implemented and pushed, not seen by the user.
Next: the user looks at it, then task 16 (delete a component). The paragraphs below are older.

## Task 18
- `model/wiring.ts` (`Wiring`, `rewire`), `ForwardField`/`TakeField` in `fields.ts`, `WirePanel.tsx`, `ReferenceInput.tsx`.
- Decided with the user: a second `targets` source replaces the first (`concat` stays text); `discovery.docker`,
  `local.file_match`, `prometheus.scrape`, `prometheus.remote_write` got declarations.
- Verified (Windows): `npm test` (71), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: drag to connect, rules replaced, a non-matching drag, Disconnect by mouse and by
  keyboard, the two forms, the "sends nowhere" marks. Console 404s: favicon and `/metrics` of the test proxy. Not run:
  nginx, Docker image build, HA, Firefox, touch, a screen reader; `targets`, metrics and the **+ Add block** form in the
  browser.
- The legend can cover the left dot of the lowest block; panning the graph frees it.

2026-12-25. Task 15 (forms and creation, 0.11.0) is `IN_PROGRESS`: implemented and pushed, not seen by the
user. Next: task 18 (connections). The paragraph below is older.

## Task 15
- `model/settings.ts` (nested blocks as declarations, `Form`), `model/settingsTypes.ts`, `BlockFields.tsx`; `writeBlock` is
  recursive. Decisions with the user: no `password`/`bearer_token` fields; connections by graph and list (task 18).
- `alloy validate` 1.23.0 requires a `listener` for syslog, although the reference page calls it optional.
- Verified (Windows): `npm test` (61), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0, from an empty folder: create all five types, add a stage, edit endpoint and basic_auth,
  add and remove blocks, 420 px window. Console 404s: favicon and `/metrics` of the test proxy. Not run: nginx, Docker image
  build, HA, Firefox, touch, a screen reader.
- An added attribute with a longer name is not aligned (`alloy fmt` would align it).
- A test stand of an earlier session (`C:\temp\al05`, `e2e.py serve`, ports 12346, 12347, 12399) was still running.

2026-12-25. Task 17 (hints, 0.10.0) is `IN_PROGRESS`: implemented and committed, the user has not seen it. Task 14 (0.9.0) is
`IN_PROGRESS`: pushed, not seen by the user. Task 17 is pushed too. Neither is run on HA. Tasks 13 (0.8.0) and 12 (0.7.0) are `DONE` and pushed. Tasks 15
and 16 are `TODO`. Tasks 10 and 11 (0.6.0) and 09 (0.5.0) are `IN_PROGRESS`: HA checks and the user's tests are left.

## Task 17
- Texts: `hint` in the declarations (`TYPES`, `STAGES`, rule `ACTIONS`, `Field`), `model/sharedDocs.ts` (blocks several types
  share), `model/controls.ts` (buttons, inputs, lines). A declaration is also a `BlockDoc` (`attrs`, `blocks`), from which
  `model/explain.ts` explains a source text. A new type (task 15) brings `hint`, `attrs` and `blocks`.
- UI: `Tooltip.tsx` (the only tooltip), `ActionButton.tsx`, `SourceText.tsx`. It replaced the card popup and `title` attributes.
- Attributes are described for `loki.process` stages, the relabel components, `loki.write`, `loki.source.journal`, `syslog`,
  `api`, `docker`, `file` (chosen with the user); other types have only their own hint. Back, Cancel, Discard and OK have none.
- Facts: the reference pages of the `v1.23.0` tag of grafana/alloy.
- Verified (Windows): `npm test` (52), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: hover, keyboard focus, tap and a 420 px touch window, form and chain save. Only console
  error: the missing `favicon.ico`. Not run: nginx, Docker image build, HA, Firefox, a real touch device, a screen reader.
  The legend style was corrected afterwards and looked at again.

## Task 14
- Backend: `change.go` (one file of a save), `save.go` takes a list and rolls all back; `createFile` uses `os.Link`. Limits 512 KiB
  per file, 1 MiB per save; nginx `client_max_body_size 8m`.
- UI: `AddBlock.tsx`, `CreateForm.tsx`, `model/create.ts`, `model/change.ts`, `SourceComponent`; `Review`/`EditFlow` take changes.
- `relabel_rules` is accepted by api, awsfirehose, azure_event_hubs, docker, gcplog, gelf, heroku, journal, kafka, syslog
  (`alloy validate` 1.23.0).
- Verified (Windows): `npm test` (46), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the CSP
  against a local Alloy 1.23.0: taken label, create unconnected, with a source, with a source that had rules; one console error,
  the missing `favicon.ico`. Not run: nginx, Docker image build, HA, `os.Link` on the HA `/config`, a failing save in the browser.
- An added `relabel_rules` line is not aligned with the other `=` when its name is longer (`alloy fmt` would align it).

## Task 13
- `model/chain.ts` + `ChainKind`, `model/draft.ts`, `useChain.ts`, `ChainActions.tsx`, `StagePanel.tsx`, `RulePanel.tsx`,
  `DraftForm.tsx`, `BlockInputs.tsx`, `SidePanel.tsx`, `OpButton.tsx`.
- Verified (Windows): `npm test` (39), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the CSP
  against a local Alloy 1.23.0: drag, add, edit of an added rule, copy, delete, undo, save, a 420 px window, and on the stage page
  move, add, delete, undo, save. The only 404s come from the test proxy (no Alloy API, no favicon). Not run: nginx, Docker image
  build, HA, Firefox, touch input, dragging on the stage page, `discovery.relabel` and `prometheus.relabel` in the browser.
- A saved rule is still saved on its own from its form; while changes are pending it is read-only. Added and copied rules are
  edited in the pending changes.

## Task 12
- Model: `model/block.ts`, `fields.ts`, `rule.ts`, `component.ts` (types table), `write.ts` (changed attributes only), `lines.ts`.
- UI: `RulesPage.tsx`, `BlockForm.tsx`, `FieldInput.tsx`, `EditFlow.tsx` (review and save, shared with `Editor.tsx`), `BlockText.tsx`.
- Backend: `Node` struct; `args` on components, `rules` for the three relabel components; `nameStart` on arguments.
- Rule fields are off exactly where `Validate()` of Alloy v1.23.0 rejects them, so `keep`/`drop` leave `target_label` and
  `replacement` on although Alloy ignores them there. Target label syntax is left to `alloy validate`.
- Verified (Windows): `npm test` (33), `tsc`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind
  the CSP against a local Alloy 1.23.0: edit and save of a rule and of `max_cache_size`, off fields, narrow window, stage page
  and text editor. Only console error: missing `favicon.ico`. Not run: nginx, Docker image build, HA, `discovery.relabel` and
  `prometheus.relabel` in the browser.

## Task 11
- `ui/src/assets/`: logo and Roboto 400 (latin) from Alloy 1.23.0; origin, license and trademark note in `NOTICE.md` there.
- Dark mode keeps the dark panel colours; the original bar is light only.
- Verified (Windows): `npm test`, `npm run build`, `tests/test_addon.py`, `go vet`, `go test`; headless Edge behind the CSP
  against a local Alloy 1.23.0, compared with its own UI: same height (51 px) and logo position, no console errors, light,
  dark, stage page, 420 px wide. Not run: nginx itself, Docker image build, HA.

## Verified for task 10 (Windows)
`go vet`, `go test`, `npm test` (23), `npm run build`, `tests/test_addon.py`, addon-check. Headless Edge, built UI and backend
behind the nginx paths and the CSP against a local Alloy 1.23.0: cards, counts, rate, hover box, click, dark and light, no errors.
Not run: nginx itself, Docker image build, anything of 0.6.0 on HA, a red stripe, journal rates in the browser.
The counter names were read on HA (0.5.0). `GET /metrics` there is allowed (user, 2026-12-25).

## Open question of the user: what exactly was dropped, per stage?
Alloy 1.23.0 only counts dropped lines by `reason`. Live debugging of `loki.process` publishes the entries that go in and out of
the whole component, not of each stage. Not designed; a possible later task.

## HA checks of task 09 (0.5.0, read-only, 2026-12-25)
- Agent part before the user test passed: 0.5.0 started, `editable` true, `stale` false, 10 components healthy, only the known nginx
  buffering warnings. Baseline copies of the five files: `E:\src\alloy_ha_check\before` (outside the repo; delete after task 09).
- Left: the user's add / save / delete steps of the spec and the two agent comparisons.
- The user asked next for much more information on the component graph page; a proposal is waiting for approval.

## Completed by task 07
`ui/src/model/chain.ts` + `chain.test.ts`, `model/templates.ts`, `dropTarget` in `model/layout.ts`; `StageGraph.tsx` (drag and
drop), `App.tsx` (pending changes), new `StageActions.tsx`, `StageForm.tsx`, `Fields.tsx`, `Review.tsx` (diff and Save, shared with
`Editor.tsx`).

## Verified for task 07 (2026-12-24, Windows)
- `npm test`, `npm run build`, `tests/test_addon.py`.
- Local Alloy 1.23.0: `alloy validate` and a real load accept every template.
- Headless Edge, built backend and UI behind the nginx paths and the CSP: drop outside, move and back (nothing pending), drag into
  `stage.match`, delete, add, edit of an added stage, one save byte-exact (CRLF, Cyrillic); 422 and 502 leave the file as it was
  and keep the changes; undo; all templates saved. No CSP errors.
- Not run: nginx itself, Docker image build, anything on HA, touch input, a narrow window.

## Behaviour to know
- `alloy validate` accepts a `stage.match` without nested stages (action `keep`), the reload rejects it (502, file restored). The
  `match` template therefore has a nested `label_drop`.
- A stage moved into a chain with a single stage gets no blank line: that chain is not blank-separated.
- An added `stage.match` has no **Add inside**, and its nested stages show in the graph only after the save.

## HA checks of task 08 (0.4.1, read-only)
- Add-on 0.4.1 started, `config_dir` `/config`, 5 files listed, `editable` true, `stale` false, all 10 components healthy.
- No errors or warnings from Alloy since the last start. nginx warns that the UI bundle is buffered to a temporary file
  (harmless).
- The add-on info does not report mappings, so the missing HA config mapping is checked only by `tests/test_addon.py`.
- Before the push (Windows): `tests/test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`.

## HA checks (2026-12-24)
- Add-on 0.4.0 started, `config_dir` `/config`, 5 files parsed, all 10 components healthy, log shows the one-time copy and no errors.
- The user edited a comment in `40-push.alloy`, saved (notice shown) and downloaded the files; the reload succeeded.
- Loki through Grafana: journal, container, syslog, host-monitor and camera lines arrive. Host journal lines of systemd, kernel,
  NetworkManager, dockerd and containerd match Loki line by line around the restart and for 30 minutes after it; audit not compared.
- A query at 21:44 UTC showed no `source="journal"` line after the restart; later queries had all of them. Cause not found.
- The add-on's watchdog switch is off on HA.
- Host and add-on logs: `GET /api/hassio/host/logs` and `/api/hassio/addons/<slug>/logs` with `HA_TOKEN` (header `Range`).

## Completed by task 06
`config.yaml` (0.4.0, `app_config:rw`, `config_dir` `/config`), `run.sh` (one-time copy), `nginx.conf` (`/-/reload`, `/-/support`
blocked), default folder in `backend/`, docs, tests.

## Verified for task 06 (2026-12-24, Windows)
`tests/test_addon.py` (includes the copy step of `run.sh` run with `sh` on temporary folders), `go vet`, `go test`, `npm test`,
`npm run build`. Not run: `nginx -t`, Docker image build, the mappings and the copy on HA.

## Completed by task 05
`ui/src/model/edit.ts`, `diff.ts`, `Editor.tsx`, changes in `App.tsx`, `Details.tsx`, `usePipeline.ts`; `commentStart`;
`backend/download.go` (`GET /api/download`, zip); `client_max_body_size 4m` for `/pipeline/api/`.

## Verified for task 05 (2026-12-24, Windows)
`npm test`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`. Headless Edge against local Alloy 1.23.0, the built
backend and UI behind a small proxy with the nginx paths and the CSP: stage and comment save byte-exact (CRLF, Cyrillic), 422 and
409 leave the file untouched, zip content, component save, blocked node click with unsaved text; no CSP errors.
Not run: nginx itself (body size), Docker image build, anything on HA.

## Completed by task 04
`backend/save.go`, `backend/save_test.go`; `source`/`hash`/`editable` in `GET /api/pipeline`; `-editable` in `run.sh`; a check in
`tests/test_addon.py`.

## Verified (2026-12-24)
- `go vet`, `go test` (also on the real smart-home files), `tests/test_addon.py`.
- Windows, local Alloy 1.23.0 + the built backend: good save 200; syntax error 422, nothing touched; `local.file` with a missing file
  passes validate, reload returns 400 ("error during the initial load: ..."), the save returns 502, file and running copy are
  restored and the old components are healthy.
- A taken listen port (`loki.source.syslog`) does **not** fail the reload: 200, the component even reports healthy.
- HA, 0.3.0 through real Ingress (headless Edge, the ingress URL itself, not inside the HA panel frame): `/pipeline/` and assets 200,
  CSP, API lists 5 files without parse errors, component graph all healthy, `loki.process.journal` stage page. Only error:
  `favicon.ico` 404.

## Not verified
- Save on Linux / on HA: `run.sh` with the new flag (only `sh -n`), Docker image build of this code (no Docker on this PC),
  symlink rejection (cannot create symlinks on this PC, the test skips that case).

## Decisions
- Files are the source of truth, parsed by `github.com/grafana/alloy/syntax`; edges come from references in the files, the Alloy API
  only gives health. Stage pages are separate from the component graph. See `ARCHITECTURE.md`.
- New dependencies: Go `alloy/syntax`; npm `react`, `react-dom`, `@xyflow/react`, `@dagrejs/dagre`; dev `vite`, `typescript`,
  `@vitejs/plugin-react`, types (exact versions in the lockfile).
- Stage classes only describe type and summary; `validate()`, `toAlloy()` and form schemas come with stage 2.

- The files are in the add-on config folder, so no AppArmor profile and no write access to the HA config folder. The HA mapping
  was read-only for one release (the copy) and is removed in 0.4.1.

## Open
- The smart-home docs name the add-on config folder; its `tools/ha_addon.py` cannot write there.
- The files on HA have older header comments than the copies in smart-home (`00-write`, `30-syslog`), and `40-push` has the user's
  test comment.

## Pending approvals
- The old review server of task 05 is stopped.


Earlier entries:
Task 59, spike of recording and replay (2026-12-27, done, no add-on code; `docs/tasks/59-debug-record-spike.md`):
recording is cheap (no losses, no measurable CPU at live rates); selected lines are joined by `stage.multiline`; replay
of one line takes 10-27 s on the PC, too slow for stepping. **Alloy crashes when a debug stream is closed under load**
(upstream bug, also in the stock page). Proposed, not approved: patch 0003 for the crash, then a spike of per-stage live
debugging in the patched Alloy. Decided by the user: one debugger page switching between mockups A and B, history, one or
several lines selectable, recording on a button.
Next prompt (new chat): "Add-on `alloy_logs`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status),
`docs/tasks/61-stage-debug-spike.md` and `ARCHITECTURE.md` (Patched Alloy). Write the spec of patch 4 (per-stage live
debugging) and wait for my approval."

HA checks of 0.31.0 (2026-12-27, read-only): started, 11 components healthy, config loaded, 0 dropped entries; CSP with a
nonce; on `loki.process.journal` (47 top-level rows) 44 editor windows opened, no console errors; `/api/match` answers.
`npm test` with the live files: 157 passed. Not checked: save, phone and touch. The user's remarks were not given.
Debugging (request of the user, 2026-12-27): a separate page, lines seen flowing, a conditional stop, one line walked
back and forth with in/out per step; also from history or pasted. Mockups A, B, C, waiting for the user's choice:
https://claude.ai/artifact/3zA39PD2vj63YEFV8Yf7wj. Alloy cannot be paused: a stop means catch a line and replay a copy.

Latest (2026-12-27): task 58, **0.31.0** (block editor, tasks 51-57, which replaced 49 and 50): merged into `main` and pushed to `origin/main` (6d2bb8e),
not run on HA. Passed on Windows: `tests/test_addon.py`, `go vet`,
`go test` (without and with `ALLOY_CONFIG_DIR`; with it `TestDryRunStagesReal` also needs `DRYRUN_LABELS`),
`npm test` (157), `npm run build`, `45-check/headers.sh` (CSP), `52-check` to `57-check` (no CSP violation). The check
`run.sh` scripts exit 0 even when `check.mjs` fails: read their output. Docker image not built (no Docker on this PC).
The user has given no remarks on the screenshots, so none are listed. Open: a block for `(?i:...)` on a part of an
expression. After the push and the update by the user: read-only checks on HA; selecting by touch on the phone.
Next prompt (new chat): "Add-on `alloy_logs`. Read `alloy_logs/CLAUDE.md`, `HANDOFF.md` (Status) and `ARCHITECTURE.md`
(Block editor). I updated to 0.31.0: run the read-only checks on HA. My remarks: ..."

## Block editor of selectors and regexes (agreed in chat 2026-12-26; specs 51-58)
- The user's remarks on the page with 49/50: too many inputs; selected parts of a sample cannot be deleted.
- Direction (user): a popup editor for every selector and regex field, the editor kind taken from the field, so that a
  regex is not typed whole by hand (typing in the editor is fine). "Do what the editor can do."
- Proposed, not yet approved as a design: the expression is a chain of readable blocks, added by selecting in a sample
  line or from a searchable list; what is not recognized stays a "regex" block with its text; matches are checked live
  on log lines, with RE2 in the backend; templates for passwords, tokens, JWT, start of a traceback.
- Fields: `selector` of `stage.match` (LogQL: labels and line filters), `expression` of `stage.drop`, `stage.replace`,
  `stage.regex`, `firstline` of `stage.multiline`, `regex` of relabel rules (matches the whole value). `stage.pattern`
  is not a regex.
- Mockup: https://claude.ai/artifact/8bFPXoxuKg6sawy1xcwSpv (source `C:\temp\alloy-editor-mock\selector-editor.html`).
  Rebuilt 2026-12-26 on the block set (version "Block editor"): six field tabs, parses existing values, three presets,
  OTBR stays raw. Its parser read and rewrote all 122 expressions unchanged. Matching is the browser engine, not RE2.
  Accepted by the user (2026-12-26, "such an editor will do").
- No ready editor to embed was found (web search: plain-regex, chenz24/regex-studio (AGPL), VisualRegex, regulex, grex
  (WASM, our CSP would block it), elastic/go-grok as a source of named patterns).
- Count over `E:\src\smart-home\instances\home\logs\alloy` (not compared with HA), by the constructs used, not tried in
  an editor. "now" = only literals, `\d+`, `\S+`, `.*?`; "additions" = also one of words, optional piece, end of line,
  ignore case, `[^x]+`, `\s`, `\w`, `\b`; "text" = the rest.

  | Where | Total | now | additions | text |
  |---|---|---|---|---|
  | `stage.replace` | 63 | 13 | 3 | 47 |
  | `firstline` | 24 | 0 | 0 | 24 |
  | relabel `regex` | 22 | 20 | 2 | 0 |
  | `stage.drop` | 8 | 5 | 2 | 1 |
  | `stage.regex` | 5 | 0 | 1 | 4 |

  `firstline`: the script gave 15 "additions" (`^[^...]`, a negation), moved by hand to "text". Relabel: 9 are IP
  addresses with an unescaped dot, counted as "now". Selectors: 148, all fit the model of task 49, 17 keep a raw line
  regex.
- **Decomposition into blocks** (done 2026-12-26 with a throwaway parser; 122 expressions, 61 distinct; structure only,
  matches not tested): all split into blocks. Flat chain 91, one level of "one of" 17, two levels 11, three levels 3.
  Recommended as raw: 2 (`firstline` of OTBR, a negation spelled out in three levels).
- Blocks: text (with chips for newline, tab, CR, ESC), character run (digits, non-space, space, word, set, all except)
  with a count, any character, start/end/word boundary, one of words, one of variants (nested), optional piece,
  captured piece (plain or named), ignore case; a repeated group occurs once. Presets worth having: "line does not
  start with" (15 `firstline` are only that), exception line (10 `stage.replace`), date and time.
- 9 relabel values are IP addresses with an unescaped dot: the editor must not silently change them.
- **Specs** 51-58 (2026-12-26, approved). No release of 49/50. Kept: the parser of `model/selector.ts` (without its
  words/starts/contains forms) and the reading of live lines; `selector-builder.ts`, the sample-line UI and
  `model/sample.ts` are replaced. Added by the user: the pencil as a suffix inside the field, the `?` there too.
- Read in Alloy v1.23.0 while writing: `stage.replace` replaces only the groups (the mockup replaced a match without
  groups); relabel `regex` is `^(?s:...)$`; there are also `regex` fields in `json`, `logfmt`,
  `structured_metadata` and `skip_regex` in `luhn`.
- **Task 51** (done, 2026-12-26; not released): see `docs/tasks/51-regex-block-model.md`, "As built". `npm test` (147,
  with `ALLOY_CONFIG_DIR`) and `npm run build` passed; no user interface, so nothing to try on HA.
- **Open for the user:** 10 real line filters are `raw` because of `(?i:...)`, a flag for a part of the expression. A
  block for it is not in the spec.
- **Task 52** (done, 2026-12-26; not released): the pencil in `stage.drop` `expression` and relabel `regex` opens the
  window; see `docs/tasks/52-regex-editor-window.md`, "As built". `npm test` (151 passed, 2 skipped without
  `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py` and `52-check` (light, dark, 390 px, keyboard, a save
  through `alloy validate`, no CSP violation; the only console error is a 404 of `favicon.ico` in the test server)
  passed. Not run on HA. The user has not yet given remarks on the screenshots.
- **Task 53** (done, 2026-12-26; not released): the window shows what the expression matches, see
  `docs/tasks/53-editor-matching.md`, "As built". New dependency: none. Passed: `go vet`, `go test`, `npm test` (155,
  2 skipped without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `53-check` (real Alloy, made-up lines,
  no CSP violation), `50-check`, `52-check`. Not run on HA. The user has not yet given remarks on the screenshots.
- Seen on the screenshots: at 900 px height the checked lines are below the fold of the window; scroll to see them.
- **Task 54** (done, 2026-12-26; not released): a piece selected in a checked line becomes a block, see
  `docs/tasks/54-editor-block-from-selection.md`, "As built". New dependency: none. Passed: `npm test` (152, 2 skipped
  without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `54-check`, `52-check`, `53-check`; backend not
  changed. Not run on HA. Not verified: selecting by touch (the user tries it on the phone).
- **Task 55** (done, 2026-12-26; not released): every regex field has the editor, see
  `docs/tasks/55-editor-other-regex-fields.md`, "As built". New dependency: none. Passed: `go vet`, `go test`,
  `npm test` (155, 2 skipped without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `55-check`,
  `52-check`, `53-check`, `54-check`. Not run on HA. The user has not yet given remarks on the screenshots.
- **Task 56** (done, 2026-12-27; not released): the selector of `stage.match` is edited in the same kind of window, see
  `docs/tasks/56-editor-selector.md`, "As built". The builder of task 49 is removed. New dependency: none. Passed:
  `npm test` (155, 2 skipped without `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py`, `52-check` to
  `56-check`. Not run on HA. The user has not yet given remarks on the screenshots.
- Screenshots for the user: `C:\temp\alloy56-shots` (and `alloy55-shots`; delete after the review).
- **Next** (new chat):

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md,
ARCHITECTURE.md ("Block editor"), HANDOFF.md ("Status", "Block editor") and
docs/tasks/57-hints-inside-fields.md. Implement task 57, update docs/tasks/00-index.md and HANDOFF.md,
commit, show me screenshots, stop. No release and no push.
```

Release 0.30.0 (tasks 46-48): version commit fed696d, merged and pushed to `origin/main` (1ffac1b)
on 2026-12-26, not run on HA. Next: the user updates the add-on and looks at the page.

Latest: task 45 (the switch to Angular, 0.29.0) is done and in `origin/main` (merge 8696408), see "Task 45". Tasks 46-48 are released in 0.30.0:
see "Task 48", "Task 47", "Task 46" and "Remarks of the user on the Angular page". The rest of this section is older.

2026-12-25. Task 28 (dry run of stages in the page, 0.23.0) is `IN_PROGRESS`: pushed, not run on HA. Readable
stage and rule names (0.22.0) and task 27 are pushed. Task 26 (rules, 0.20.0) is not run on HA either. Next:
the user updates the add-on, runs a dry run of stages and of rules; write duration and peak memory
here. Task 29 (option `live_debugging`, 0.24.0) is on HA and works; then the picking of dry-run lines.

Task 25 (dropped lines on the stage page, 0.19.0) is `IN_PROGRESS`: in `origin/main`, not seen by the user. HA ran 0.18.0 at the
last read and offers an update. Tasks 22-24 wait for the user's remarks too.

HA host (read-only, 2026-12-25): memory 68.7 % used, swap 66 % used; total RAM not read (SSH refused the connection).

## Raw fields scheme: dropped (decided by the user, 2026-12-25)
The user keeps only what the stock live debugging shows. Tasks 30-32 are not done, the line picker included.
- Task 30 was built (`14711a7`, never pushed) and reverted (`3298357`); the version is 0.24.0 again.
- How to read the source fields: `ARCHITECTURE.md`, "Raw source fields". syslog: live debugging of
  `loki.source.syslog.syslog`; journal fields are not shown anywhere.
- `05-journal-raw.alloy` removed from HA (user's request, the add-on's save): `/-/ready` 200, `journal_raw` gone, the
  `journal` source answers.
- Next: task 31 (decided by the user): an own Alloy build with live debugging for journal and push; syslog has it
  (seen on HA 2026-12-25, `Original` with all `__syslog_*`). Spec `docs/tasks/31-patched-alloy.md`, no code yet.

## Task 50: a beginning from a sample line (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/50-variant-from-sample-line.md`, "As built". No new dependency, backend
  unchanged. `45-check/serve.sh` takes `ALLOY_AT` for a real Alloy.
- To tell the user: selecting by touch is not tried; on a phone the `Sample line` field opens the keyboard; any
  change of the stage selection now gives new inputs.
- Screenshots for the user: `C:\temp\alloy50-shots` (delete after the review).
- Next: the user's look, then a release of 49 and 50 (version, `CHANGELOG.md`, push) only on approval. In a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 50", "Task 49") and ARCHITECTURE.md ("Angular front end"). Tasks 49 and 50 are done and not released.
My remarks after looking at the page: <remarks>. Propose first; no release and no push without approval.
```

## Task 49: selector builder of stage.match (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/49-selector-builder.md`, "As built". No new dependency, backend unchanged.
- To tell the user: no pattern filters (Alloy refuses them); a selector with `or` is text only; **is one of** with one
  value reopens as `=~`; 71 real selectors read as "starts with", 17 stay a regex (`^a|^b` and unanchored ones).
- Screenshots for the user: `C:\temp\alloy49-shots` (delete after the review).
- Next: the user's look, then task 50. No release and no push without approval. In a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 49"), ARCHITECTURE.md ("Angular front end") and docs/tasks/50-variant-from-sample-line.md. Implement task 50,
update docs/tasks/00-index.md and HANDOFF.md, commit, show me screenshots, stop. No release and no push without approval.
```

## Tasks 49, 50: selector builder (specs written, 2026-12-26, no code)
- The user asked for an editor of `stage.match` selectors and picked "a variant from a sample line". Mockup:
  https://claude.ai/artifact/8xwhXXFeKCansGMdgv8NUi (hand-drawn; controls not tried by hand).
- A count over the user's local configs (148 selectors, not compared with HA: SSH refused): all fit the model
  (label conditions + line filters); 51 are labels only, 9 words, 81 start-of-line regexes, 7 other regexes.
## Task 48: the other forms in Angular Material (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/48-other-forms-look.md`, "As built".
- To tell the user: `forward_to` is a drop-down with ticks, not a column of checkboxes; nested blocks have no groups;
  `Form | Code` keeps its place, empty, while input is unsaved.
- Screenshots for the user: `C:\temp\alloy48-shots` (delete after the review; `C:\temp\alloy47-shots` too).
- Next: the user's look at the whole page, then a release (version, `CHANGELOG.md`, push) only on approval. No task
  is left in the index for this work. In a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 48", "Task 47", "Task 46") and ARCHITECTURE.md ("Angular front end"). Tasks 46-48 are done and not released.
My remarks after looking at the page: <remarks>. Propose first; no release and no push without approval.
```

## Task 47: stage forms in Angular Material (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/47-stage-forms-look.md`, "As built". No new dependency, backend unchanged.
- To tell the user: `Delete` is under the form, not in the footer; the graph and the rules list keep the small `?`;
  the rules page already has chips and toggles.
- Screenshots for the user: `C:\temp\alloy47-shots` (delete after the review).
- Task 48 is done, see "Task 48". The prompt it was started with:

```
Add-on alloy_logs in E:\src\home-assistant-addons, branch alloy_logs/task31. Read alloy_logs/CLAUDE.md, HANDOFF.md
("Task 47"), ARCHITECTURE.md ("Angular front end") and docs/tasks/48-other-forms-look.md. Implement task 48, update
docs/tasks/00-index.md and HANDOFF.md, commit, show me screenshots, stop. No release and no push without approval.
```

## Task 46: stage list as cards, no tree mode (done, 2026-12-26; not released)
- One list in file order; a card is the type and the comment (cut, whole in the tooltip); each `match` opens by its arrow.
  `web/src/model/sections.ts` and its test are deleted. `DOCS.md` follows. No new dependency, backend unchanged.
- Run on Windows: `web` 111 tests and build, `tests/test_addon.py`, `docs/tasks/43-check` in headless Edge (light, dark,
  390 px; long comment cut, no sideways scrolling, no CSP violation; 404 of `favicon.ico` and the expected 409 only).
  Not verified: on HA, touch, a screen reader.
- To tell the user: `drops lines` on a dropping `match` (chosen by Claude); arrows of matches without a comment have the
  same name for a screen reader.
## Remarks of the user on the Angular page: decided, specs written (2026-12-26, no code yet)
- Specs: `docs/tasks/46-stage-list-cards.md`, `47-stage-forms-look.md`, `48-other-forms-look.md` (all `TODO`).
- Decided: no tree mode (the switch and the rail go; each `match` still opens by its arrow, several at once); a card is
  the type and under it the comment, cut, whole in the tooltip, no code and no generated phrases; section headers go;
  forms after `twinkly_garland` task 09; lists are typed as chips; `true`/`false` settings are toggles.
- Mockup (cards and `stage.drop` form, drawn by hand, not Material, not checked in a browser):
  https://claude.ai/artifact/UxwKUJnQhuakDJ7eDEjSKf. It still shows the section headers, which are dropped.
- Told to the user: two `match` cards without a comment look the same until opened.
- Chosen by Claude, to tell the user with the screenshots of 46: `drops lines` on the right of a dropping `match`.
- Task 46 is done, see "Task 46". No push, no release without approval.

## Task 45: switch to Angular, React removed (done, 2026-12-26; 0.29.0, pushed to `origin/main`, runs on HA)
- Built and checked: `docs/tasks/45-switch-to-angular.md`, "As built". `ui/` is gone; the model is in `web/src/model/`.
  New dependency: `@types/node` 26.6.12 (dev), the one `ui/` had.
- Next: the user reviews the whole page. To tell them: no dry runs and no dragging of stages; Copy and Delete of a rule
  are in its panel; Settings are in the top bar.
- Risk: HA builds the image on the host, short of memory. The build peaks at 0.8 GB on Windows (React: 0.2 GB). If the
  update fails there, this is the first thing to check; a CI-built image (`image:` in `config.yaml`) would avoid it.
- On HA (read-only, 2026-12-26): the image built, 0.29.0 started, 11 components healthy, add-on memory 152 MB. Through
  ingress in headless Edge: graph, the four `loki.process` pages (`journal`: 47 rows, 356 expanded), the three rules
  pages, a stage panel; no CSP violation, only the `favicon.ico` 404.
- Seen there, not a defect of the switch: a row of `stage.drop` or `stage.limit` shows setting names only; the line rate
  jumps between 0 and 5/s (5 s windows, bursty traffic).
- Not verified: saving and a real Alloy reload, touch, a screen reader.
- Local review page: `sh docs/tasks/45-check/serve.sh <config folder> <empty work folder>` after `npm run build` in
  `web/`. Servers of `40-check` from an earlier session also still run (`C:/temp/alloy40`).
- Open: the legend covers much of a phone screen; no `favicon.ico`; the component id is cut on a phone.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, HANDOFF.md ("Task 45") and
ARCHITECTURE.md ("Angular front end"). Here are my remarks on the Angular page: ... Do not push without approval.
```

## Task 44: rules page in Angular (done, 2026-12-26; not released)
- What was built and checked: `docs/tasks/44-angular-rules-page.md`, "As built". No new dependency; released add-on
  unchanged. Not seen by the user. Every page of React is now ported, except the dry runs (dropped by decision).
- To tell the user at the review: Copy and Delete of a rule are in its panel, not on its tile; Settings are in the top bar.
- Remaining: the switch and removal of React (**no spec yet**; what it needs is under "Task 43").
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 44" and "Task 43"). Write the spec of the switch to the Angular page and the removal of React
(new-task) and do it. I review the whole page after it. Do not push without approval.
```

## Task 43: stage page in Angular (done, 2026-12-26; not released)
- Task 37 (`ui/src/model/sections.ts`) and task 43: what was built and checked is in their "As built". No new
  dependency; released add-on unchanged. Not seen by the user.
- To tell the user at the review: no move of a stage into or out of a `match` (the React page drags it); the component
  id is cut on a phone.
- Remaining: rules page, switch and removal of React (**no specs yet**). The switch needs: the model, logo and Roboto
  beside `web/` in the image, the nginx lines of `ARCHITECTURE.md`, moving `ui/src/model/` if `ui/` goes.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 43"). Write the spec of the Angular rules page (new-task) and do it. The port goes on to the removal of
React without reviews between the tasks. Do not push without approval.
```

## Task 42: add, connect, disconnect, delete (done, 2026-12-26; not released)
- Built and checked: `docs/tasks/42-angular-add-connect-delete.md`, "As built" (one deviation: `INPUTS.ports`). No new
  dependency; released add-on unchanged.
- Remaining: stage page, rules page, switch and removal of React. **No specs yet**: the next session writes the spec of
  the stage page (task 37, stage sections model, is still `TODO` and the page builds on it) and then does it.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 42") and alloy_logs/docs/tasks/37-stage-sections-model.md. Do task 37, then write the spec of the
Angular stage page (new-task) and do it. The port goes on to the removal of React without reviews between the tasks.
Do not push without approval.
```

## Task 41: component forms and saving in Angular (done, 2026-12-26; not released)
- The user saw the page of task 40: no remarks. They want the whole port up to the removal of React and review it then.
- Built and checked: `docs/tasks/41-angular-forms-save.md`, "As built". New dependency of `web/`: `@angular/forms`
  22.3.4. Released add-on unchanged.
- Remaining: 42 (spec written), stage page, rules page, switch and removal of React (no specs yet). The switched add-on
  has no dry runs until debugging is designed anew.
- Servers of the `40-check` of an earlier session may still run (`C:/temp/alloy40`, ports 12400-12401).
- Open: the legend covers much of a phone screen; no `favicon.ico`.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 41") and do alloy_logs/docs/tasks/42-angular-add-connect-delete.md. The port goes on to the removal of
React without reviews between the tasks. Do not push without approval.
```

## Task 40: pipeline page in Angular, read-only (done 2026-12-26)
- Details and what was verified: `docs/tasks/40-angular-pipeline-page.md`, "As built". Released add-on unchanged.
- New dependencies of `web/`: `@foblex/flow` 19.5.0, `@dagrejs/dagre` 3.1.5.
- See it: `npm run build` in `web/`, then `docs/tasks/40-check/serve.sh "" C:/temp/<folder>`, page
  `http://127.0.0.1:12400/pipeline/`.
- Open: the legend covers a card in left-to-right and much of a phone screen (open, no decision); no `favicon.ico`.
## Task 39: spike of the component graph (done, 2026-12-26)
- The user chose `@foblex/flow` with the look of `docs/tasks/39-spike/foblex/look/` (`ARCHITECTURE.md`, "Component
  graph"; the spec of task 40 says the same). Comparison and other variants: `39-spike/foblex/README.md`.
- Verified on Windows: `check.mjs` in headless Edge through nginx with the CSP, a made-up config of 10 components, light
  and dark. Not verified: touch, pinch, a screen reader, the Docker build, HA ingress.
- Open: in left-to-right the expanded legend covers the lower left card (the user was told, no decision). Report the
  static `style` attributes to `ngx-vflow` or `@foblex/flow` upstream (needs the user's word).
- Commits of the spike are on `alloy_logs/task31`, not pushed.
- Next, in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 39") and do alloy_logs/docs/tasks/40-angular-pipeline-page.md. Do not push without approval.
```

## Task 38: Angular skeleton (done, 2026-12-26; not released, not run on HA)
- `web/`: top bar, Download with a tooltip, the component names from `api/pipeline`. The released page, `Dockerfile`,
  `nginx.conf` and the version are unchanged. Versions, CSP and nginx lines: `ARCHITECTURE.md`, "Angular front end".
- Verified on Windows: `web` build; `ui` 111 tests and build; `tests/test_addon.py`; headless Edge through nginx
  1.31.11 (Windows) with those lines, the backend and a copy of the smart-home configs: light and dark, first load and
  reload, no CSP violation, Download works, a new nonce each time. Without the nonce the browser reports violations.
  The only console error was the missing `favicon.ico`.
- Not verified: nginx of Debian, the Docker build (`npm ci` of `web/` on arm64), HA ingress. npm 11 did not run the
  install scripts of `esbuild`, `lmdb`, `msgpackr-extract` here; the build works without them.
- Next: task 37 or 39 (independent), each in a new chat:

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Angular front end"),
HANDOFF.md ("Task 38") and do alloy_logs/docs/tasks/39-angular-graph-spike.md. Do not push without approval.
```

## Design of the stage page (2026-12-26, mockups only, no code)
- The user: design the `loki.process` page first, without the dry runs; debugging is to be designed separately, maybe
  differently. The released dry runs stay as they are.
- Mockups are a Design artifact (not in the repo). Chosen: **A2** (list with sections, form on the right, `match`
  collapses) and, second, **A3** (all expanded, a branch rail on the left). Not chosen for now: B2, B3, C, D.
- Refined 2026-12-26, not yet seen by the user. A3 is now the expanded mode of A2 (switch Collapsed/Expanded, same
  rows, sections and form, plus the branch rail).
- Sections come from what blocks write, not from comments. A section is a run of top-level blocks whose label sets
  overlap (a `match` counts the union of its stages). Blocks writing no label form "Changes the line"; `label_drop` is
  its own section "Removes". A comment stays a note of a block, shown in the form only.
- A collapsed `match` shows its result: `name = value` for a constant, `name ← source` for a computed value,
  "changes the line" when it also rewrites the line, and the number of stages.
- The user chose A3 and, on 2026-12-26, to move the whole page to Angular without the dry runs: `ARCHITECTURE.md`,
  "Angular front end". Specs 37-39 are written. Not designed: adding stages in the list.
- Next step: "Task 38" above.

## Task 36: sample dry run, before and after (0.28.0, pushed 2026-12-25, not run on HA)
- HA, 2026-12-25 (read-only): 0.27.0 installed, 0.28.0 offered. **Run all** there: 19 and 50 lines, 20 prefixes, 24 s,
  peak 194 MiB (task 35, "On HA"). Not the `journal` pipeline by its size; **Compare** not run.
- `IN_PROGRESS` only for the HA check. Details and what was verified: `docs/tasks/36-sample-run-compare.md`, "As built".
  No new dependency. Tasks 34-36 are pushed.
- To the user: update to 0.28.0, capture 50 `journal` lines, **Run all** (write duration and peak
  memory into task 35), change a late stage, **Compare** (duration into task 36). No further task is planned before that.
- After it: the live feed on the pages of the sources (decided 2026-12-25, not specified yet).

Next-session prompt (after the user has tried 0.28.0):

    Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Sample dry run") and
    HANDOFF.md ("Task 36"). I ran Run all and Compare on HA: <duration, peak memory, remarks>. Write the numbers into
    docs/tasks/35-sample-run-ui.md and 36-sample-run-compare.md and propose what to do next. Do not change Home Assistant
    and do not push without approval.

## Task 35: sample dry run, page (0.27.0, pushed 2026-12-25, not run on HA)
- `IN_PROGRESS` only for the HA check. Details and what was verified: `docs/tasks/35-sample-run-ui.md`, "As built".
  `npm test` (109), `npm run build`, `tests/test_addon.py` pass. No new dependency; backend unchanged.
- To the user, tasks 34 and 35 are pushed: update, capture 50 `journal` lines, **Run all**; write the
  duration and peak memory into task 35 and confirm or change the batch of 5 of task 34.
- Open, proposed to the user: the first stage inside a `stage.match` counts as changed because of extracted values that
  Alloy adds there (`backend/dryrun_sample.go` and `stageViews`; the one-line run shows it too).

## Task 34: sample dry run, backend (done, 2026-12-25; pushed, not run on HA)
- `backend/dryrun_sample.go`, API and behaviour in `docs/tasks/34-sample-run-backend.md`, "As built". No new
  dependency, no version change. `go vet`, `go test` (with the local Alloy 1.23.0) and `tests/test_addon.py` pass.
- By hand: 50 made-up lines through `journal`: 243 prefixes, 269 s, peak 229 MiB (Windows).
- Not verified: the Linux memory guards, HA, the duration on HA (the job limit is 10 minutes), requests through nginx.
- Next: task 35 (page, 0.27.0). No blockers.

## Task 33: spike of the sample dry run (done, 2026-12-25)
- Result and proposed design in `docs/tasks/33-sample-run-spike.md`; harness `docs/tasks/33-spike/`. No add-on code changed.
- 50 lines through the real `journal` pipeline work: 148 s, peak 288 MiB (Windows), 241 prefixes, over `maxRuns` 150 and
  the 120 s limit of today. 0 differences against lines run alone (2 lines). `stage.multiline` joins lines.
- HA runs 0.26.0 (read-only check, 2026-12-25). HA host not measured.
- Specs written (2026-12-25) from the recommended design: tasks 34 (backend), 35 (page, 0.27.0), 36 (comparison,
  0.28.0); `ARCHITECTURE.md`, "Sample dry run". The user's own changes to the design were not given (the prompt had only
  a placeholder). No new dependency, no code.
- Choices made in the specs, open to the user's remarks: batch of 5 prefixes above 10 lines; limits 600 prefixes, 10 min;
  a job nobody polls for 60 s is cancelled; the comparison is against the last finished run.
## Earlier prompt of task 33 (done)

    Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Dry run",
    "Captured lines"), HANDOFF.md ("Task 33") and docs/tasks/33-sample-run-spike.md ("Result"). Write the task specs for
    the sample dry run as recommended there, then stop. My changes to the design: ... Do not change Home Assistant and do
    not push without approval.

## Task 32: capture lines (0.26.0, pushed, not run on HA, 2026-12-25)
- Built as in `docs/tasks/32-capture-lines.md`. No new dependency, backend unchanged.
- Verified (Windows): `npm test` (106), `npm run build`, `tests/test_addon.py`; headless Edge behind the CSP (a Python
  proxy instead of nginx) with a local Alloy 1.23.0 and syslog: capture and dry run on a stage and a rules page, 420 px.
  Not run: journal and push streams of the patched build (parser tested on texts only), nginx, Docker image, HA.
- Next: the user tries it on HA (journal and push lines; duration and memory of a dry run); then task 33 (spike). The dry runs of tasks 26 and 28
  are still not confirmed on HA.

Next-session prompt:

    Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md ("Captured lines"),
    HANDOFF.md ("Task 32") and docs/tasks/33-sample-run-spike.md. Do the spike of task 33. Do not change Home Assistant
    and do not push without approval.

## Task 31 (done, 2026-12-25)
- 0.25.0 runs on HA (`v1.23.0+alloylogs.1`); no warnings or errors in the last 200 log lines.
- Live debugging on HA: journal and syslog show `Mapped` and `Original` with the source fields (read-only check); push
  confirmed by the user, who sees the data for every source.
- Upstream PR to `grafana/alloy` (to drop the own build later): only on the user's go-ahead.
- Design of live debugging in the add-on UI: approved, see task 32.

## Task 29
- Option `live_debugging`, on by default (0.24.0), approved by the user. Verified (Windows): `tests/test_addon.py`, `go vet`,
  `go test`, `alloy validate` of the generated blocks. Not run: Docker image build, HA. UI not changed.
- HA (2026-12-25): the user updated to 0.24.0 (option on); the hand-added block is removed from `00-write.alloy` with the
  add-on's save, `/-/ready` 200. Next: the user restarts the add-on (only a start generates the block), then check the
  stream of `loki.process.syslog`.
- Docs of `loki.source.journal`: `__journal_*` labels are dropped before `forward_to`, so a `loki.relabel` in the chain
  does not see them.

## Raw journal source (on HA, approved as a trial, 2026-12-25)
- `05-journal-raw.alloy`: a second `loki.source.journal` "journal_raw", `labelmap` of `__journal_(.*)` to `raw_$1`, into
  `loki.process.journal_raw` with no outputs. Verified on HA: saved, `/-/ready` 200, live debugging shows the `raw_*` labels.
  Add-on memory before: 61 MiB (one reading, right after a restart).
- Removed from HA on 2026-12-25 at the user's request.

## Picking real lines for the dry run (request of the user, 2026-12-25; dropped, see "Raw fields scheme")
- Stages page: the lines come from the live debugging `IN` stream of the component of the card; earlier rules and stages are
  already applied. The source is shown, not chosen; dynamic filters; at most 50 lines; click a line, then Run.
- Rules page: proposed `journalctl` in the add-on (all `__journal_*` fields, history), not approved yet. A `loki.relabel`
  used only through `relabel_rules` has no live debugging data.
- Done on HA (approved): `livedebugging { enabled = true }` appended to `00-write.alloy` with the add-on's save; `/-/ready`
  200, the stream of `loki.process.syslog` answers and carries data (it was 500 before).
- The header of `00-write.alloy` names a test outside this repository: a copy of the config kept elsewhere lacks the block.

## Task 27
- `backend/dryrun_stages.go` and its test; `dryrun.go`: `start` under a lock held by the caller, the reader gets `tempAlloy`;
  `proxy_read_timeout 150s`. No new dependency. Decisions: see "As built" in the task file.
- Real `journal` pipeline, one line that enters 5 matches at the top (Windows, peak working set / duration):
  batch 5: 191 MiB / 42 s; batch 10: 248 MiB / 27 s (chosen); batch 20: 328 MiB / 21 s. Without `GOMEMLIMIT`: 197, 243,
  307 MiB, same times; 256 MiB stays as a guard. 9 runs of Alloy at batch 10. Another session ran Alloy on this PC
  at times, so single peak values may be off.
- Verified (Windows, Alloy 1.23.0): `go vet` (also `GOOS=linux`), `go test`, `tests/test_addon.py`; on the real pipeline the
  masking, the jobhunt block, the labels and the audit drop. `?token=abc` stays: rule 3 masks values of 6+ characters.
  Not run: Linux, nginx, Docker image build, HA (slower there, the duration is unknown).
- For task 28: at least one label is required; a run takes tens of seconds, the page must show that it is working.

## Modules (question of the user, 2026-12-25, not designed)
The user asked to reuse blocks (credential masking) as modules and finds the `journal` pipeline big. Answered: a shared
`loki.process` in front works today; `declare` custom components give separate outputs, not run here; the pages do not show
or edit `declare`. A task only if the user asks.

## Task 28
- Verified (Windows): `npm test` (101), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: a refused run, saved and pending stages, a dropped line, `match`, 420 px wide, and the
  real `journal` pipeline (352 cards, 27 s). Found and fixed: each run of Alloy stamped the line anew
  (`use_incoming_timestamp`). Not run: nginx, Docker image build, HA, Firefox, touch, a screen reader.

## Task 27
- `backend/dryrun_stages.go` and its test; `dryrun.go`: `start` under a lock held by the caller, the reader gets `tempAlloy`;
  `proxy_read_timeout 150s`. No new dependency. Decisions: see "As built" in the task file.
- Real `journal` pipeline, one line that enters 5 matches at the top (Windows, peak working set / duration):
  batch 5: 191 MiB / 42 s; batch 10: 248 MiB / 27 s (chosen); batch 20: 328 MiB / 21 s. Without `GOMEMLIMIT`: 197, 243,
  307 MiB, same times; 256 MiB stays as a guard. 9 runs of Alloy at batch 10. Another session ran Alloy on this PC
  at times, so single peak values may be off.
- Verified (Windows, Alloy 1.23.0): `go vet` (also `GOOS=linux`), `go test`, `tests/test_addon.py`; on the real pipeline the
  masking, the jobhunt block, the labels and the audit drop. `?token=abc` stays: rule 3 masks values of 6+ characters.
  Not run: Linux, nginx, Docker image build, HA (slower there, the duration is unknown).
- For task 28: at least one label is required; a run takes tens of seconds, the page must show that it is working.

## Modules (question of the user, 2026-12-25, not designed)
The user asked to reuse blocks (credential masking) as modules and finds the `journal` pipeline big. Answered: a shared
`loki.process` in front works today; `declare` custom components give separate outputs, not run here; the pages do not show
or edit `declare`. A task only if the user asks.

## Readable stage names (request of the user, 2026-12-25, proposed, not approved)
A stage card shows the type name (`Replace`, `Static labels`), not `stage.replace`; the same for similar places. Today the
title is `get title()` in `ui/src/model/stage.ts`; component cards already have names (`model/component.ts`).

## Task 26
- `backend/dryrun.go` (runner for tasks 27, 28: `dryRunner.run(ctx, config, read)`), `dryrun_rules.go`, `dryrun_linux.go`
  (`Pdeathsig`); UI `model/dryrun.ts`, `useDryRun.ts`, `DryRun.tsx`. No new dependency.
- Decisions: refused below 300 MiB `MemAvailable` (flag `-dryrun-min-mem`), `GOMEMLIMIT` 256 MiB, 30 s; the temporary Alloy
  gets only `PATH`, `HOME`, `HOSTNAME`, temp folders, `LOKI_URL`, `JOURNAL_PATH`.
- Verified (Windows): `go vet` (also `GOOS=linux`), `go test` with a run against Alloy 1.23.0, `npm test` (97),
  `npm run build`, `tests/test_addon.py`; headless Edge behind the CSP: saved, changed and unsaved rules, a drop, 420 px wide.
  Not run: `oom_score_adj`, `/proc/meminfo`, `VmHWM` and `Pdeathsig` on Linux, nginx, Docker image build, HA.

## Task 25
- `dropReason`/`dropsByReason` in `model/stage.ts`, `parseReasons` in `model/metrics.ts`, `StageGraph.tsx` reads `/metrics`.
- Verified (Windows): `npm test` (92), `npm run build`, `tests/test_addon.py`; headless Edge behind the CSP against a local
  Alloy 1.23.0 that dropped lines, also 420 px wide. Not run: `go vet`/`go test` (backend unchanged), Docker image, HA.

## Experiment: dry run of stages and rules (2026-12-25, not designed, no code in the repo)
- Stages: a temporary second Alloy with `loki.source.api` on localhost that forwards to one `loki.process` per prefix of the
  stages (0..N); the results are read from `/api/v0/web/debug/loki.process.sN?sampleProb=1` (needs `livedebugging`).
  41 stages of the real `journal` pipeline: 816 KiB of config, ready in 5.5 s, all 42 results 1 s after the push, about
  410 MiB RSS (the rules run alone: about 125 MiB).
- Rules: one `discovery.relabel` per prefix with the input labels as its target, `__*` labels too; the result is in
  `exports.output` of the component API. 16 rules: ready in 0.5 s. No log line is needed.
- Not tried: a line that a stage drops (expected: no `[OUT]` of that prefix), `multiline`, `limit`, `sampling`, `geoip`,
  timestamps, Linux, the HA host (its free memory and speed are unknown), running next to the live Alloy in the add-on.
- Alloy 1.23.0 on Windows often wrote no log to stderr when started from a script; live debugging did not depend on it.

## Tasks 23 and 24
- Facts: the stage sources of Alloy v1.23.0. `DecimalField`, `NumberListField`, `check` and `slots` in `model/stage.ts`;
  `Added.children` in `model/draft.ts`; `backend/pipeline.go` keeps the rules of `stage.truncate`.
- Verified (Windows): `npm test` (90), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`, addon-check; `alloy validate`
  of the 20 forms of task 23 and a load of all of them but `geoip` (no database); headless Edge behind the CSP against a local
  Alloy 1.23.0: 19 stages added and saved, a saved `limit` changed, `metrics` and `truncate` added, changed before the save,
  blocks added and removed after it. Not run: nginx, Docker image build, HA, Firefox, touch, a screen reader.
- The tile of a stage without a summary argument lists its attribute names (as before).

2026-12-25. Task 22 (stage forms, part 1, 0.16.0) is `IN_PROGRESS`: committed, not pushed, not seen by the user.

## Task 22
- `fields` for 9 stage types in `model/stage.ts`, `NewStage.tsx`, `MapInput.tsx` (every map field, also of the sources);
  `templates.ts` is gone. A list or map with one item per line stays so.
- Verified (Windows): `npm test` (86), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: the nine forms open clean, save of `replace` and of a map row, Code and back, a new stage
  of each type and `empty` saved and loaded, `match` with `drop` and inner stages is refused (file unchanged). Not run: nginx,
  Docker image build, HA, Firefox, touch, a screen reader.
- Left: forms for the other 22 types (a later task; `sampling` and `limit` need a fractional number field).

2026-12-25. Task 21 (a click opens the form, 0.15.0) is `IN_PROGRESS`: on HA, waiting for the user's remarks on the forms.
0.15.0 on HA (read-only, 2026-12-25): started, `editable` true, `stale` false, 10 components healthy, one known nginx buffering
warning (last 400 log lines). The forms were not opened on HA.
Task 19 (source forms, 0.14.0) is `IN_PROGRESS`: on HA, the user's remark became task 21. Task 20 (replace syslog-ng) is
`TODO`, low priority.
Task 16 (0.13.0) is `IN_PROGRESS`: pushed, not seen by the user (as task 18).

## Task 21
- 0.15.0, pushed. A click on a block opens its form (`showForm` in `App.tsx`); Code and Delete are in the form
  panel; Processor: the header button is **Settings**; Label Rules: no header button.
- Verified (Windows): `npm test` (80), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: every click path, Code and back, Delete up to the diff, unsaved input; no console errors.
  Not run: nginx, Docker image build, HA.
- Seen, not changed: the card's hint stays over the form until the pointer moves.
- 0.14.0 on HA (read-only, 2026-12-25): started, `editable` true, `stale` false, 10 components healthy, no new warnings.
  The forms were not opened on HA.

## Task 19
- `model/clientSettings.ts`, `serverSettings.ts`, `sourceSettings.ts` (replace `sharedDocs.ts`); `TargetsField`,
  `Field.options`/`multiline`; component `warn`.
- No field: secrets, PEM text, `http_headers`, `proxy_connect_header`, `claims`, deprecated `refresh_interval` of
  `loki.source.docker`, experimental syslog options.
- Verified (Windows): `npm test` (80), `tsc`, `npm run build`; every field of every creatable type filled, `alloy validate` and
  load with 1.23.0 (no OAuth token was fetched, no Docker daemon); headless Edge behind the CSP: the seven source forms saved.
  Not run: nginx, Docker image build, HA, Firefox, touch, a screen reader; editing a saved file of the new types.
- `alloy validate` accepts what a load rejects: `raw` syslog, `oauth2` without a secret, a client CA without
  `client_auth_type`. The save then rolls back.
- Open (asked the user): publish a gRPC port; Docker access (`docker_api`, needs protection mode off).

## Task 16
- `Wiring.remove` (changes and what gets disconnected, or a refusal), `ByteText.withoutBlock` in `model/splice.ts`,
  `ChangePanel.tsx` (was `WirePanel.tsx`), `FileChange` without content = removal; backend `{"delete": true}` in `change.go`.
- Decided with the user: a file with a separate comment stays; a use that is not an item of a declared attribute refuses the
  whole removal. References from unlabelled blocks are not listed by the backend; `alloy validate` rejects such a save.
- Verified (Windows): `npm test` (77), `tsc`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind
  the CSP against a local Alloy 1.23.0: refusal for `array.concat`, delete of taken rules (file removed), delete of a connected
  processor (file stays). Console 404s: favicon, `/metrics` and the Alloy API of the test proxy. Not run: nginx, Docker image
  build, HA, Firefox, touch, a screen reader.
- `alloy validate` 1.23.0 rejects a folder that uses the deprecated `concat`, so no save works on such files.

## Before task 16
2026-12-25. Task 18 (connections, 0.12.0) is `IN_PROGRESS`: implemented and pushed, not seen by the user.
Next: the user looks at it, then task 16 (delete a component). The paragraphs below are older.

## Task 18
- `model/wiring.ts` (`Wiring`, `rewire`), `ForwardField`/`TakeField` in `fields.ts`, `WirePanel.tsx`, `ReferenceInput.tsx`.
- Decided with the user: a second `targets` source replaces the first (`concat` stays text); `discovery.docker`,
  `local.file_match`, `prometheus.scrape`, `prometheus.remote_write` got declarations.
- Verified (Windows): `npm test` (71), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: drag to connect, rules replaced, a non-matching drag, Disconnect by mouse and by
  keyboard, the two forms, the "sends nowhere" marks. Console 404s: favicon and `/metrics` of the test proxy. Not run:
  nginx, Docker image build, HA, Firefox, touch, a screen reader; `targets`, metrics and the **+ Add block** form in the
  browser.
- The legend can cover the left dot of the lowest block; panning the graph frees it.

2026-12-25. Task 15 (forms and creation, 0.11.0) is `IN_PROGRESS`: implemented and pushed, not seen by the
user. Next: task 18 (connections). The paragraph below is older.

## Task 15
- `model/settings.ts` (nested blocks as declarations, `Form`), `model/settingsTypes.ts`, `BlockFields.tsx`; `writeBlock` is
  recursive. Decisions with the user: no `password`/`bearer_token` fields; connections by graph and list (task 18).
- `alloy validate` 1.23.0 requires a `listener` for syslog, although the reference page calls it optional.
- Verified (Windows): `npm test` (61), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0, from an empty folder: create all five types, add a stage, edit endpoint and basic_auth,
  add and remove blocks, 420 px window. Console 404s: favicon and `/metrics` of the test proxy. Not run: nginx, Docker image
  build, HA, Firefox, touch, a screen reader.
- An added attribute with a longer name is not aligned (`alloy fmt` would align it).
- A test stand of an earlier session (`C:\temp\al05`, `e2e.py serve`, ports 12346, 12347, 12399) was still running.

2026-12-25. Task 17 (hints, 0.10.0) is `IN_PROGRESS`: implemented and committed, the user has not seen it. Task 14 (0.9.0) is
`IN_PROGRESS`: pushed, not seen by the user. Task 17 is pushed too. Neither is run on HA. Tasks 13 (0.8.0) and 12 (0.7.0) are `DONE` and pushed. Tasks 15
and 16 are `TODO`. Tasks 10 and 11 (0.6.0) and 09 (0.5.0) are `IN_PROGRESS`: HA checks and the user's tests are left.

## Task 17
- Texts: `hint` in the declarations (`TYPES`, `STAGES`, rule `ACTIONS`, `Field`), `model/sharedDocs.ts` (blocks several types
  share), `model/controls.ts` (buttons, inputs, lines). A declaration is also a `BlockDoc` (`attrs`, `blocks`), from which
  `model/explain.ts` explains a source text. A new type (task 15) brings `hint`, `attrs` and `blocks`.
- UI: `Tooltip.tsx` (the only tooltip), `ActionButton.tsx`, `SourceText.tsx`. It replaced the card popup and `title` attributes.
- Attributes are described for `loki.process` stages, the relabel components, `loki.write`, `loki.source.journal`, `syslog`,
  `api`, `docker`, `file` (chosen with the user); other types have only their own hint. Back, Cancel, Discard and OK have none.
- Facts: the reference pages of the `v1.23.0` tag of grafana/alloy.
- Verified (Windows): `npm test` (52), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the
  CSP against a local Alloy 1.23.0: hover, keyboard focus, tap and a 420 px touch window, form and chain save. Only console
  error: the missing `favicon.ico`. Not run: nginx, Docker image build, HA, Firefox, a real touch device, a screen reader.
  The legend style was corrected afterwards and looked at again.

## Task 14
- Backend: `change.go` (one file of a save), `save.go` takes a list and rolls all back; `createFile` uses `os.Link`. Limits 512 KiB
  per file, 1 MiB per save; nginx `client_max_body_size 8m`.
- UI: `AddBlock.tsx`, `CreateForm.tsx`, `model/create.ts`, `model/change.ts`, `SourceComponent`; `Review`/`EditFlow` take changes.
- `relabel_rules` is accepted by api, awsfirehose, azure_event_hubs, docker, gcplog, gelf, heroku, journal, kafka, syslog
  (`alloy validate` 1.23.0).
- Verified (Windows): `npm test` (46), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the CSP
  against a local Alloy 1.23.0: taken label, create unconnected, with a source, with a source that had rules; one console error,
  the missing `favicon.ico`. Not run: nginx, Docker image build, HA, `os.Link` on the HA `/config`, a failing save in the browser.
- An added `relabel_rules` line is not aligned with the other `=` when its name is longer (`alloy fmt` would align it).

## Task 13
- `model/chain.ts` + `ChainKind`, `model/draft.ts`, `useChain.ts`, `ChainActions.tsx`, `StagePanel.tsx`, `RulePanel.tsx`,
  `DraftForm.tsx`, `BlockInputs.tsx`, `SidePanel.tsx`, `OpButton.tsx`.
- Verified (Windows): `npm test` (39), `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind the CSP
  against a local Alloy 1.23.0: drag, add, edit of an added rule, copy, delete, undo, save, a 420 px window, and on the stage page
  move, add, delete, undo, save. The only 404s come from the test proxy (no Alloy API, no favicon). Not run: nginx, Docker image
  build, HA, Firefox, touch input, dragging on the stage page, `discovery.relabel` and `prometheus.relabel` in the browser.
- A saved rule is still saved on its own from its form; while changes are pending it is read-only. Added and copied rules are
  edited in the pending changes.

## Task 12
- Model: `model/block.ts`, `fields.ts`, `rule.ts`, `component.ts` (types table), `write.ts` (changed attributes only), `lines.ts`.
- UI: `RulesPage.tsx`, `BlockForm.tsx`, `FieldInput.tsx`, `EditFlow.tsx` (review and save, shared with `Editor.tsx`), `BlockText.tsx`.
- Backend: `Node` struct; `args` on components, `rules` for the three relabel components; `nameStart` on arguments.
- Rule fields are off exactly where `Validate()` of Alloy v1.23.0 rejects them, so `keep`/`drop` leave `target_label` and
  `replacement` on although Alloy ignores them there. Target label syntax is left to `alloy validate`.
- Verified (Windows): `npm test` (33), `tsc`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`; headless Edge behind
  the CSP against a local Alloy 1.23.0: edit and save of a rule and of `max_cache_size`, off fields, narrow window, stage page
  and text editor. Only console error: missing `favicon.ico`. Not run: nginx, Docker image build, HA, `discovery.relabel` and
  `prometheus.relabel` in the browser.

## Task 11
- `ui/src/assets/`: logo and Roboto 400 (latin) from Alloy 1.23.0; origin, license and trademark note in `NOTICE.md` there.
- Dark mode keeps the dark panel colours; the original bar is light only.
- Verified (Windows): `npm test`, `npm run build`, `tests/test_addon.py`, `go vet`, `go test`; headless Edge behind the CSP
  against a local Alloy 1.23.0, compared with its own UI: same height (51 px) and logo position, no console errors, light,
  dark, stage page, 420 px wide. Not run: nginx itself, Docker image build, HA.

## Verified for task 10 (Windows)
`go vet`, `go test`, `npm test` (23), `npm run build`, `tests/test_addon.py`, addon-check. Headless Edge, built UI and backend
behind the nginx paths and the CSP against a local Alloy 1.23.0: cards, counts, rate, hover box, click, dark and light, no errors.
Not run: nginx itself, Docker image build, anything of 0.6.0 on HA, a red stripe, journal rates in the browser.
The counter names were read on HA (0.5.0). `GET /metrics` there is allowed (user, 2026-12-25).

## Open question of the user: what exactly was dropped, per stage?
Alloy 1.23.0 only counts dropped lines by `reason`. Live debugging of `loki.process` publishes the entries that go in and out of
the whole component, not of each stage. Not designed; a possible later task.

## HA checks of task 09 (0.5.0, read-only, 2026-12-25)
- Agent part before the user test passed: 0.5.0 started, `editable` true, `stale` false, 10 components healthy, only the known nginx
  buffering warnings. Baseline copies of the five files: `E:\src\alloy_ha_check\before` (outside the repo; delete after task 09).
- Left: the user's add / save / delete steps of the spec and the two agent comparisons.
- The user asked next for much more information on the component graph page; a proposal is waiting for approval.

## Completed by task 07
`ui/src/model/chain.ts` + `chain.test.ts`, `model/templates.ts`, `dropTarget` in `model/layout.ts`; `StageGraph.tsx` (drag and
drop), `App.tsx` (pending changes), new `StageActions.tsx`, `StageForm.tsx`, `Fields.tsx`, `Review.tsx` (diff and Save, shared with
`Editor.tsx`).

## Verified for task 07 (2026-12-24, Windows)
- `npm test`, `npm run build`, `tests/test_addon.py`.
- Local Alloy 1.23.0: `alloy validate` and a real load accept every template.
- Headless Edge, built backend and UI behind the nginx paths and the CSP: drop outside, move and back (nothing pending), drag into
  `stage.match`, delete, add, edit of an added stage, one save byte-exact (CRLF, Cyrillic); 422 and 502 leave the file as it was
  and keep the changes; undo; all templates saved. No CSP errors.
- Not run: nginx itself, Docker image build, anything on HA, touch input, a narrow window.

## Behaviour to know
- `alloy validate` accepts a `stage.match` without nested stages (action `keep`), the reload rejects it (502, file restored). The
  `match` template therefore has a nested `label_drop`.
- A stage moved into a chain with a single stage gets no blank line: that chain is not blank-separated.
- An added `stage.match` has no **Add inside**, and its nested stages show in the graph only after the save.

## HA checks of task 08 (0.4.1, read-only)
- Add-on 0.4.1 started, `config_dir` `/config`, 5 files listed, `editable` true, `stale` false, all 10 components healthy.
- No errors or warnings from Alloy since the last start. nginx warns that the UI bundle is buffered to a temporary file
  (harmless).
- The add-on info does not report mappings, so the missing HA config mapping is checked only by `tests/test_addon.py`.
- Before the push (Windows): `tests/test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`.

## HA checks (2026-12-24)
- Add-on 0.4.0 started, `config_dir` `/config`, 5 files parsed, all 10 components healthy, log shows the one-time copy and no errors.
- The user edited a comment in `40-push.alloy`, saved (notice shown) and downloaded the files; the reload succeeded.
- Loki through Grafana: journal, container, syslog, host-monitor and camera lines arrive. Host journal lines of systemd, kernel,
  NetworkManager, dockerd and containerd match Loki line by line around the restart and for 30 minutes after it; audit not compared.
- A query at 21:44 UTC showed no `source="journal"` line after the restart; later queries had all of them. Cause not found.
- The add-on's watchdog switch is off on HA.
- Host and add-on logs: `GET /api/hassio/host/logs` and `/api/hassio/addons/<slug>/logs` with `HA_TOKEN` (header `Range`).

## Completed by task 06
`config.yaml` (0.4.0, `app_config:rw`, `config_dir` `/config`), `run.sh` (one-time copy), `nginx.conf` (`/-/reload`, `/-/support`
blocked), default folder in `backend/`, docs, tests.

## Verified for task 06 (2026-12-24, Windows)
`tests/test_addon.py` (includes the copy step of `run.sh` run with `sh` on temporary folders), `go vet`, `go test`, `npm test`,
`npm run build`. Not run: `nginx -t`, Docker image build, the mappings and the copy on HA.

## Completed by task 05
`ui/src/model/edit.ts`, `diff.ts`, `Editor.tsx`, changes in `App.tsx`, `Details.tsx`, `usePipeline.ts`; `commentStart`;
`backend/download.go` (`GET /api/download`, zip); `client_max_body_size 4m` for `/pipeline/api/`.

## Verified for task 05 (2026-12-24, Windows)
`npm test`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`. Headless Edge against local Alloy 1.23.0, the built
backend and UI behind a small proxy with the nginx paths and the CSP: stage and comment save byte-exact (CRLF, Cyrillic), 422 and
409 leave the file untouched, zip content, component save, blocked node click with unsaved text; no CSP errors.
Not run: nginx itself (body size), Docker image build, anything on HA.

## Completed by task 04
`backend/save.go`, `backend/save_test.go`; `source`/`hash`/`editable` in `GET /api/pipeline`; `-editable` in `run.sh`; a check in
`tests/test_addon.py`.

## Verified (2026-12-24)
- `go vet`, `go test` (also on the real smart-home files), `tests/test_addon.py`.
- Windows, local Alloy 1.23.0 + the built backend: good save 200; syntax error 422, nothing touched; `local.file` with a missing file
  passes validate, reload returns 400 ("error during the initial load: ..."), the save returns 502, file and running copy are
  restored and the old components are healthy.
- A taken listen port (`loki.source.syslog`) does **not** fail the reload: 200, the component even reports healthy.
- HA, 0.3.0 through real Ingress (headless Edge, the ingress URL itself, not inside the HA panel frame): `/pipeline/` and assets 200,
  CSP, API lists 5 files without parse errors, component graph all healthy, `loki.process.journal` stage page. Only error:
  `favicon.ico` 404.

## Not verified
- Save on Linux / on HA: `run.sh` with the new flag (only `sh -n`), Docker image build of this code (no Docker on this PC),
  symlink rejection (cannot create symlinks on this PC, the test skips that case).

## Decisions
- Files are the source of truth, parsed by `github.com/grafana/alloy/syntax`; edges come from references in the files, the Alloy API
  only gives health. Stage pages are separate from the component graph. See `ARCHITECTURE.md`.
- New dependencies: Go `alloy/syntax`; npm `react`, `react-dom`, `@xyflow/react`, `@dagrejs/dagre`; dev `vite`, `typescript`,
  `@vitejs/plugin-react`, types (exact versions in the lockfile).
- Stage classes only describe type and summary; `validate()`, `toAlloy()` and form schemas come with stage 2.

- The files are in the add-on config folder, so no AppArmor profile and no write access to the HA config folder. The HA mapping
  was read-only for one release (the copy) and is removed in 0.4.1.

## Open
- The smart-home docs name the add-on config folder; its `tools/ha_addon.py` cannot write there.
- The files on HA have older header comments than the copies in smart-home (`00-write`, `30-syslog`), and `40-push` has the user's
  test comment.

## Pending approvals
- The old review server of task 05 is stopped.

## Environment notes
- Windows Alloy 1.23.0: `C:\Program Files\GrafanaLabs\Alloy\alloy-windows-amd64.exe`. No Docker on this PC.
- The browser check used Python Playwright with `channel='msedge'` and a small proxy with the nginx paths and the CSP. The task 07
  script and its server were removed; use ports other than those of the old server above.
