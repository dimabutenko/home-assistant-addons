# Changelog

## 0.38.0
- The debugger has one view, the former **Stepper**: the **Flow** view is removed.
- The buttons **First**, **Back**, **Step**, **Next change** and **Next breakpoint** are icons; their names are in the tooltips.

## 0.37.0
- Lines can be kept on disk while Loki is down: a `loki.write` with a `wal` block sends them afterwards, also after a restart of the add-on. The default pipeline does not turn it on, see "Keeping lines while Loki is down" in the documentation.
- The write-ahead log of `loki.write` is not part of add-on backups.

## 0.36.4
- A live debugging page closed while nothing flowed no longer leaves its connection open for an hour, ending with an error in the add-on log.

## 0.36.3
- The add-on log no longer gets an error for every minute of a quiet live debugging stream, nor a warning for every load of a large pipeline.

## 0.36.2
- The stage page of a `loki.process` and the page of relabel rules show what the running Alloy says about the component, with the **Live debugging** button.

## 0.36.1
- Fixed: through Home Assistant the pipeline graph showed no rates on its lines, and live debugging of a component got no data.

## 0.36.0
- The add-on opens on the pipeline page. **The stock Alloy UI is removed:** its addresses answer 404.
- Every line of the pipeline graph shows how much passed over it per second.
- The panel of a component shows what the running Alloy says about it: health and its message, arguments in effect, exports and debug info.
- Live debugging of any component, on its own page.

## 0.35.1
- Fixed: a block placed inside a `stage.match` was shown without its title and form, and did not open on the stage page.

## 0.35.0
- **Reusable blocks**: a named piece of a `loki.process` with parameters and slots, used in several places. The files hold a short `stage.use`, the definition is `blocks/<id>.stages`, and the add-on puts the stages in their place in the copy that Alloy runs.
- On the stage page a place is one card with a form of its values; **Add stage** adds one, **Detach** turns it back into its stages.
- **Make block** turns stages you already have into a block and puts it in the places like them.
- A block has its own page: change the definition for all its places, or delete it.
- The **Debugger** shows which stages belong to which place.
- Files with `stage.use` do not run in a plain Alloy or in an earlier version of the add-on: **Detach** every place before going back.

## 0.34.0
- Publishes UDP port 5514: Alloy receives the syslog of the devices itself, syslog-ng is not needed. **Stop syslog-ng before this version starts:** both use the port. Needs the new `30-syslog.alloy` in the config folder.
- The settings forms no longer warn about a syslog listener on 5514/udp.

## 0.33.0
- **Debugger**: a line is followed from its source. Before the stages come what `loki.source.journal`, `.syslog` or `.api` read and every rule of `relabel_rules` and `loki.relabel` on the way to the `loki.process`, with the labels before and after; a rule opens in the editor.
- The list also has the lines a rule drops before the stages, and marks lines that did not arrive or whose source was not seen.
- One recording now holds up to 16 MiB of lines.
- The build of Alloy is now `v1.23.0+alloylogs.3`: the live debugging messages of the three sources carry the time with nanoseconds.

## 0.32.0
- New page **Debugger** of a `loki.process`, opened from the top bar and from the stage page. **Record** catches real lines as they arrive; pick one or several and step through the stages forward and back: what came into each stage and what went out, labels, extracted values, structured metadata and time, and where a line was dropped or joined into another.
- Two views of the same lines: **Flow** (the stages as cards) and **Stepper** (the stage tree).
- **Breakpoint** on a stage: the first line that reaches it, matches an expression there or is dropped there is opened. The log flow is not paused.
- The page needs the option `live_debugging`. The recorded lines are kept in memory only.

## 0.31.1
- Fix: closing **Live debugging** or the graph stream while logs are flowing no longer crashes Alloy. The build of Alloy is now `v1.23.0+alloylogs.2`.

## 0.31.0
- **Block editor** of regexes: the pencil in a regex field of a stage or a label rule opens the expression as a chain of readable blocks, added from a searchable list (with presets such as date and time) or changed one by one. What the blocks cannot say stays text, and an expression you did not change is written back as it was.
- The window shows what the expression matches and captures, and for `stage.replace` the line after the replacement, on lines you paste or, in a `loki.process` stage that reads the line, take **From the log**. A piece selected in such a line becomes a block.
- The `selector` of `stage.match` has a window of the same kind: conditions on labels and on the line, the line conditions as blocks, and for each line whether it passes and why not.
- The `?` of a form field is inside the field.

## 0.30.0
- Stages of a `loki.process`: one list in the order they run, without sections and without the collapsed and expanded modes. A card shows the type and the comment of the stage; each `stage.match` opens by its arrow.
- Forms of stages, components and label rules are cards by meaning with outlined fields. A list is typed as chips, a `true`/`false` setting is a switch, several receivers are picked from a drop-down list.

## 0.29.0
- The **Pipeline graph** page is new (Angular instead of React), with the same files, checks and saving.
- Component graph: top to bottom or left to right, zoom, minimap, legend; connecting also from the keyboard.
- Stages of a `loki.process`: a list in sections by what the stages write, collapsed or expanded, a `stage.match` shows its result. Stages move by **Move up** and **Move down**.
- Label rules: a numbered list; **Copy** and **Delete** are in the panel of a rule.
- **Gone for now:** the dry runs of stages and rules with **Capture lines**, **Run all** and **Compare**, and dragging a stage (so a stage cannot be moved into or out of a `stage.match`; edit the text). Live debugging in the Alloy UI stays.

## 0.28.0
- **Compare** on the dry run of a `loki.process`: after a change of the stages the lines of the last run go through them again. The panel lists the lines that end differently, no longer come out or come out now, with the entry before and after, and each card shows the old number beside a number that changed. Only the stages whose result can differ are run, so it is often much faster than **Run all**.

## 0.27.0
- **Run all** on the dry run of a `loki.process`: the captured lines go through the stages together and every stage says how many reached it and were changed, dropped or joined. A click on a number lists the lines, a click on a line shows what each stage did with it. It takes minutes, with progress and **Cancel**.

## 0.26.0
- **Capture lines** for the dry runs: on the dry run of a `loki.process` and on a page of relabel rules, real lines are listed as they arrive; a click fills the input with the line and its labels.

## 0.25.0
- Live debugging now also works on the journal and HTTP push sources: every entry with its labels before and after the relabel rules, and the dropped entries. For this the add-on runs its own build of Alloy 1.23.0 (`v1.23.0+alloylogs.1`).
- The add-on is available for aarch64 only; amd64 is removed.

## 0.24.0
- New option **Live debugging**, on by default: the pages of the components can show the entries that pass through them. A `livedebugging` block in your own files still works and wins over the option.

## 0.23.0
- **Dry run** on the page of a `loki.process`: enter a log line and labels; every stage then says whether it changed the line, dropped it, did not run or cannot be checked, and a click shows the line, labels, structured metadata, timestamp and extracted values before and after it. Changes that are not saved are run too.

## 0.22.0
- Stage and rule cards show readable names: **Replace**, **Static labels**, **Label keep** instead of `stage.replace` and `labelkeep`. The config text is the same.

## 0.21.0
- Backend of the dry run of stages (`POST /api/dryrun/stages`): what a log line is after each stage of a `loki.process`. The page for it follows in a later version.

## 0.20.0
- **Dry run** on the page of a relabel component: enter labels and see them after every rule, or the rule that drops the target, also for rules that are not saved. A temporary second Alloy does it; it needs memory of the host for a moment and is refused when less than 300 MiB are available.

## 0.19.0
- The page of a `loki.process` shows the dropped lines: on the tiles of `drop`, `match` (drop), `sampling` and `limit`, and by reason for the whole component.

## 0.18.0
- Forms for `metrics` and `truncate`: their `metric.counter`, `metric.gauge`, `metric.histogram` and `rule` blocks are added, changed and removed in the form. Every stage now has a form.

## 0.17.0
- Forms for the stages `cri`, `decolorize`, `docker`, `drop`, `eventlogmessage`, `geoip`, `json`, `label_keep`, `limit`, `logfmt`, `luhn`, `output`, `pack`, `pattern`, `sampling`, `split_json`, `structured_metadata_drop`, `tenant`, `timestamp` and `windowsevent`, also for new stages.
- A form says which settings Alloy would reject together, for example in `drop` or `tenant`.

## 0.16.0
- A click on a `match`, `replace`, `static_labels`, `template`, `labels`, `regex`, `label_drop`, `multiline` or `structured_metadata` stage opens a form, with **Code** for its text. The other stages are still edited as text.
- A new stage of these types is filled in its form instead of a text template; **empty** still starts from code.
- Names and values, such as labels, are edited as a table, in the forms of the sources too.

## 0.15.0
- A click on a block opens its form. **Code** (the text of the block) and **Delete** are buttons of the form.

## 0.14.0
- **+ Add block** also creates Docker Discovery (`discovery.docker`), Docker Reader (`loki.source.docker`), File Reader (`loki.source.file`) and File Finder (`local.file_match`), with forms for their settings.
- The forms of the journal, syslog and HTTP sources have the settings they missed: `legacy_position`, `grpc`, the other `http` settings, `tls` and `tls_config`, `max_send_message_size`, `graceful_shutdown_timeout`.
- The syslog form no longer offers the `raw` format: it is experimental and Alloy of this add-on does not load it.

## 0.13.1

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 0.13.0
- **Delete** in the side panel of a component removes it together with the references to it. The panel names what gets disconnected and shows the diff of all files; **Save** writes it. A file with nothing else in it is removed.
- A reference inside an expression, or in a block whose settings are not known, blocks the removal and says where it is.

## 0.12.0
- The component graph connects blocks: drag from the right dot of one block to the left dot of another. A click on a line (or Enter on it) offers **Disconnect**. Both show the diff; **Save** writes it.
- In the forms `forward_to` is a list of tick boxes and `relabel_rules` a choice list. An expression of another shape stays text.
- A source or processor of log lines with no path to a `loki.write` is marked "sends nowhere".
- Docker Discovery, File Finder, Metrics Scraper and Metrics Output are named on the graph and can be connected.

## 0.11.0
- **+ Add block** also creates a Journal Reader, a Syslog Receiver, an HTTP Receiver, a Processor and a Loki Output, with forms for their settings, including `listener`, `http`, `endpoint` and `basic_auth` blocks.
- **Settings** in the side panel of a component edits it in the same form; an empty processor has an **Add stage** button.
- The form warns when a listener port is not the published 3500/tcp. It has no fields for passwords or tokens.

## 0.10.0
- The pipeline page explains itself: what each component, stage, rule action, form field, button and line means, as a hint on hover, keyboard focus or tap (the `?` marks).
- In the source text of a component the underlined names and references say what they are.

## 0.9.0
- **+ Add block** on the component graph creates a new component in a file of its own. For now the only type is Label Rules (`loki.relabel`), unconnected or used by a source. Rules the source used before are disconnected; their block stays.
- A save can change several files: all of them are applied or none.

## 0.8.0
- On the label rules page rules can be added, copied, deleted and moved: drag a tile, or use the buttons on it and in the side panel. A rule moves with its comment. All changes are shown as one diff and saved together; **Undo** takes back the last one.

## 0.7.0
- A click on a label rules card (`loki.relabel`, `discovery.relabel`, `prometheus.relabel`) opens its page: the rules as tiles in order, with the component settings on top. A rule and the settings are edited in a form; fields the action does not allow are off and say why. Only the changed attributes are rewritten.
- Fixed: editing a component at the very start of a file without a comment duplicated the file content in the preview.

## 0.6.0
- The top bar of the pipeline page looks like the one of the Alloy UI, with its logo and font.
- The component graph shows what each component is: an icon, a colour and a readable name per type, a legend, the number of stages or label rules, and lines per second of the sources and of the Loki output.
- Pointing at a card shows its technical name, file and line, and the totals since Alloy started (received, parse errors, dropped, sent, retries).

## 0.5.0
- On the stage page of a `loki.process` stages can be added, deleted and reordered, also into and out of `stage.match`. All pending changes are shown as one diff and saved together, with the same check, backup and restore as in 0.4.0.
- An added `stage.match` takes further nested stages only after it is saved.

## 0.4.1
- The add-on no longer has access to the HA config folder. Updating from 0.3.x: install 0.4.0 first (it copies the files), or put the `*.alloy` files into the add-on config folder by hand.

## 0.4.0
- **The config files moved** to the add-on's own config folder (`/config` inside the add-on). At the first start the files of HA `/config/alloy` are copied there; the old ones stay but are no longer read. The access to the HA config folder (read-only) will be removed in the next release.
- The graph page can edit a component or a stage as text, with its comment in a separate field, shows the diff and saves: the whole folder is validated, the old file is backed up to `/data/backups`, Alloy reloads, and the file is restored if the reload fails.
- **Download** gives a zip of all config files.
- `/-/reload` and `/-/support` are no longer reachable through Ingress.

## 0.3.0
- New page `/pipeline/` (link "Pipeline graph" in the Alloy UI), read-only: the graph of the components of the `*.alloy` files with their health, and for each `loki.process` the ordered chain of its stages, `stage.match` shown as a frame around its nested stages. A click shows the comment and the source text.
- The image now also builds the page (Node) and its backend (Go), so installing the update takes longer.

## 0.2.5
- Fix (0.2.3 and 0.2.4 did not work): the Alloy page sends `Content-Security-Policy: default-src 'self'`, so the inline script was blocked. The same script is now a file served by nginx (`/ingress-fix.js`) and loaded with `<script src>`.

## 0.2.4
- Fix (0.2.3 did not work): the Alloy UI side-menu links carry `target="_top"`, which leaves the Home Assistant panel. The script injected by nginx now scrolls to the anchor on the same page and removes `target="_top"` from other links so the UI router handles them.

## 0.2.3
- Fix: clicking a link of the side menu in the Alloy UI (such as "rule") left the Home Assistant panel. The `<base href>` of the Ingress page made `#anchor` links navigate to the Ingress root; nginx now adds a small script that scrolls to the anchor instead.

## 0.2.2
- Fix: the Ingress page was blank (the Alloy UI loads its assets from the site root). nginx in front of Alloy (port 12345, Supervisor only) puts the Ingress prefix into the page's `<base href>`; Alloy itself now listens on 127.0.0.1:12346. The add-on stops if either process exits.

## 0.2.1
- Alloy debug UI (port 12345) is available in the Home Assistant sidebar through Ingress (component graph, health, live debugging).

## 0.2.0
- Publishes TCP port 3500 for the HTTP push input of `40-push.alloy` (Loki push API; SMHUB, Host Monitor and the camera add-on send raw lines, Alloy masks secrets and sets the labels). Needs the new file in HA `/config/alloy`.

## 0.1.0
- First version: runs Grafana Alloy v1.23.0 (SHA256 checked at build) with the `*.alloy` files of HA `/config/alloy`; replaces the Promtail add-on for the Home log pipeline (files: `instances/home/logs/alloy/` in the smart-home repository).
