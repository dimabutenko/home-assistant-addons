# Alloy Logs

Runs [Grafana Alloy](https://grafana.com/docs/alloy/latest/) v1.23.0 as the log shipper of the Home Assistant host, in an own build (`v1.23.0+alloylogs.1`, see Live debugging). The add-on is for aarch64 only. It replaces the Promtail add-on (Promtail is end of life, the last release is 3.5.8).

The add-on contains no pipeline. It runs every `*.alloy` file of the config folder, by default the add-on's own one (`/config` inside the add-on; on the host it is the folder `*_alloy_logs` among the add-on config folders, reachable with the Samba or an editor add-on). The files on Home Assistant are the master copy: before copying files over them from elsewhere, download them from the graph page. The files of this installation:

| File | What it does |
|---|---|
| `00-write.alloy` | `loki.write` to `LOKI_URL` |
| `10-journal.alloy` | reads the host journal (`JOURNAL_PATH`) |
| `20-journal-pipeline.alloy` | masks secrets, sets the labels `site/device/source/service_name` |
| `30-syslog.alloy` | listens on TCP 1514 (syslog-ng forwards there), sets `device`/`site` by sender |
| `40-push.alloy` | HTTP Loki push input on port 3500 for SMHUB, Host Monitor and the camera add-on (`producer`/`name` labels in, final labels out, secrets masked) |

## Options

| Option | Default | Meaning |
|---|---|---|
| `loki_url` | `http://71dadad1-grafana-loki:3100/loki/api/v1/push` | Loki push URL, passed to the files as the environment variable `LOKI_URL` |
| `config_dir` | `/config` | folder with the `*.alloy` files; saving from the UI works only for the default |
| `log_level` | `info` | Alloy log level (written as an extra `logging` block; do not put one in your files) |
| `live_debugging` | `true` | Live debugging on the component pages of the Alloy UI. The entries are shown as they enter and leave a component, so also before masking. A `livedebugging` block in your files wins over the option |

## Live debugging

The stock Alloy shows the entries of the syslog source but not of the journal and HTTP push sources, so the add-on runs Alloy 1.23.0 with two patches (`alloy-patches/`). The pages of `loki.source.journal`, `loki.source.syslog` and `loki.source.api` then show each entry with its labels before (`Original`) and after (`Mapped`) `relabel_rules`; the journal and push pages also show the entries that the rules drop.

## What it reads / writes

- Reads the host journal (`journald: true`) and the config folder; writes to the config folder only when you save in the UI. It has no access to the HA config folder. Receives syslog on TCP 1514 inside the add-on network (not published). Port 3500 (push input) is published on the HA host.
- Sends logs only to Loki. Position of the journal reader: `/data/alloy`; previous versions of saved files (10 per file): `/data/backups`. **+ Add block** creates new `*.alloy` files in the config folder.
- Debug UI and health: port 12345 inside the add-on network (the watchdog uses `/-/ready`).

## Pipeline graph

The page "Pipeline graph" (button at the bottom right of the Alloy UI, path `/pipeline/`) draws the files of `config_dir`: the components and the references between them, coloured on the left by the health Alloy reports. A solid line carries log lines; a dashed one only means that a component uses the rules of another. Each card shows the type and name of the component, the number of stages or label rules, and for the syslog, journal and HTTP push sources and the Loki output the lines per second (from the Alloy metrics, read every 5 seconds). Pointing at a card shows its technical name, file and line and the totals since Alloy started. Dropped lines are only counted: their text and the stage that dropped them are not available. Click a `loki.process` to see its stages from top to bottom in the order they run; a `stage.match` is a frame around its nested stages. A click on a box opens its form, or its source text for a stage without one. A banner appears when the files changed after the add-on started (Alloy still runs the previous version).

## Adding a block
**Hints.** A `?` next to a card, a block, a field or a group of buttons says what it is: point at it, focus it with the keyboard or tap it; Esc closes the hint. The lines of the graph have hints too. In the source text of a component or stage the underlined names say what a setting or a reference is. The names of components and stages are explained for every type; their settings for `loki.process`, the three relabel components, `loki.write`, the journal, syslog, HTTP, Docker and file sources, `discovery.docker` and `local.file_match`.

**+ Add block** on the component graph asks for the type, then opens its form. The types are Label Rules (`loki.relabel`), Journal Reader, Syslog Receiver, HTTP Receiver, Docker Discovery, Docker Reader, File Finder, File Reader, Processor and Loki Output. Their `forward_to` and `relabel_rules` are chosen from the blocks that fit. A click on an existing block opens the same form (Label Rules: the **Settings** tile of its page; Processor: the **Settings** button of the header), with **Code** (the text of the block) and **Delete**; settings without a field stay as they are in the file. There are no fields for passwords and tokens: use `password_file`, or edit the text. Only port 3500/tcp is published: another listener, also the gRPC server of an HTTP receiver, is reachable by other add-ons only. The add-on has no access to the Docker of the host, so the Docker types work only with a Docker daemon over the network. The File Reader and File Finder see only the files of this add-on (`/config` is its config folder). Experimental settings (`raw` syslog, the Cisco extensions) have no field. The label must be a new identifier; the component gets its own file `<type>.<label>.alloy`, and an existing file is never overwritten. **Used by the source** (optional) sets `relabel_rules` of that source to the new rules in the same save: the source applies them itself, the lines still go where its `forward_to` says. A source that already used other rules is disconnected from them; their block stays, unconnected. A source whose `relabel_rules` is not a reference to one component cannot be chosen. **Review changes** shows the diff of all files, **Save** applies all of them or none. The page of new rules or of a new processor opens after the save.

## Deleting a component
**Delete** is in the form of a component (click its card; Label Rules: the **Settings** tile of its page; Processor: **Settings** in the header). A block without a form has it next to its text. The panel lists what gets disconnected and shows the diff of every file; **Save** applies all of it or nothing. The block goes with the comment directly above it. References to it are taken out: an item of `forward_to` (the list may stay empty), the `relabel_rules` line, and `targets`, which become `[]` where the block needs them. The file of the block is removed when nothing but blank space is left; a file with another block or a separate comment stays. A reference that is part of an expression such as `concat(...)`, or sits in a block of a type without declared settings, blocks the removal: the message names the block, the file and the line. Removed and changed files are backed up like any saved file.

## Connecting
Drag from the right dot of a block to the left dot of another one. Only matching blocks connect: log lines or metrics to a receiver (`forward_to`), rules to a source (`relabel_rules`), discovered targets to a block that reads them (`targets`). A click on a line, or Enter on a focused one, offers **Disconnect**. Every change shows its diff, then **Save** writes it; only the file of the referring block changes. New rules or targets replace the ones the block used; their block stays. `concat(...)` or another expression is changed in the text. A source or processor of log lines from which no path leads to a `loki.write` is marked "sends nowhere".

## Editing
**Edit** next to a text (**Code** in the form of a component) opens the comment and the source text of a component or a stage. **Review changes** shows the diff, **Save** is there. The whole folder is checked with `alloy validate`, the old file is backed up, the new one is written and Alloy reloads; if the reload fails, the old file is restored. A save is refused when the file changed since the page loaded it. Errors that only show at run time (for example a taken port) are not rolled back: the component turns red. **Download** gives a zip of all config files.

### Label rules
A click on a label rules card opens its page: the settings of the component on top, then its rules in the order they run. A click on a tile opens a form with the comment and every field; an empty field means the default shown in it. Fields the chosen action does not allow are off, and a value in them is removed on save. A value that is not a literal (for example `sys.env("...")`) is marked as an expression and edited as written. **Review changes** and **Save** work as for text; only the changed attributes are rewritten. Drag a tile to move a rule; **Copy** and **Delete** are on the tile, **Add rule** is below the list, and the panel of a rule also has **Move up**, **Move down**, **Add before** and **Add after**. A new or copied rule has a dashed frame and its form has **Apply** instead of the diff. These changes are pending like those of stages (see below).

### Dry run
The page of a relabel component has **Dry run** above the rules: enter the labels an entry arrives with (the names in `source_labels` are offered, **Add label** takes more, `__...` too; an empty value means the label is not there) and press **Run**. Each rule then shows the labels after it, with added and changed ones framed and removed ones struck through, or that it drops the entry. **After the rules** marks the `__` labels that are removed at the end. Rules that are not saved are run too; input typed into a rule form counts after **Apply** or **Save**.

The rules run in a temporary second Alloy on localhost, started for that run and stopped right after, with its data in a new folder under `/tmp`. The running Alloy and the files are not changed. A rule that refers to another component is refused. One run at a time, at most 30 seconds. Memory: about 125 MiB for 16 rules (measured on Windows; the page shows the real peak). The run is refused when less than 300 MiB of host memory are available, and the temporary Alloy is the first process the kernel kills if memory runs out.

### Dry run of stages
**Dry run** in the header of a `loki.process` page: enter one log line and its labels (the names used in the `stage.match` selectors are offered; at least one label is needed) and press **Run**. Each card then says **changed** (and what), **unchanged**, **dropped here**, **not reached**, **no match** (a `stage.match` whose selector did not match) or **not checkable** (`limit`, `sampling`, `metrics`, `tenant`, `geoip` without its database: the line is taken to pass). A click on a card shows the line, labels, structured metadata, timestamp and extracted values before and after it. Changes that are not saved are run too.

**Capture lines** instead of typing: real lines are listed as they arrive (at most 50, for at most 5 minutes) and a click fills the line and its labels. On a `loki.process` page they are read at its input; on a page of relabel rules they come from the journal, syslog and HTTP push sources that use the rules in `relabel_rules`, with the labels before the rules. It needs **Live debugging**. The lines are shown before any masking, stay in the browser tab and are not stored.

**Run all (N lines)** runs the captured lines together, saved stages or not. **Lines** narrows them to one value of a label that a `stage.match` selector names (for example one container), which is 2-3 times faster. Each card then says how many lines **reached** it and were **changed**, **dropped**, **joined** (by `stage.multiline`) or had **no match**, and whether it is **not checkable**. A click on a number lists those lines; a click on a line shows the cards for that line, as after a run of one line. Lines of a sample need not be neighbours in the real log, so a join may not happen there.

It takes minutes: 50 lines through a pipeline of 370 stages took 4.5 minutes and 229 MiB of memory on a Windows PC (not measured on Home Assistant, which is slower); a run stops after 10 minutes. The panel can be closed while it runs; leaving the page of the component or closing the tab cancels it. One dry run runs at a time. The result is kept for 15 minutes.

After a change of the stages, saved or not, **Compare** runs the lines of the last finished run again. The panel sums up which lines **end differently**, **no longer come out** and **come out now** (the line, labels, structured metadata or timestamp after the last stage); a click on a line shows that entry before and now. A number on a card that differs is shown as before → now; a new or edited stage is marked **new** and has only the new numbers. The stages in front of the first change are not run again, so a change near the end takes seconds and a change at the start takes as long as **Run all**. A comparison is always against the last finished run; after 15 minutes, or when the page was reloaded, use **Run all** first.

It uses a temporary second Alloy like the dry run of rules; nothing is sent to Loki, and the line is not stored or logged. A long pipeline is run in several parts: about half a minute and 250 MiB of memory for a pipeline of 370 stages (measured on Windows), at most 2 minutes. `multiline` is run with a short wait, which does not change a single line.

### Stages
On the stage page of a `loki.process`:

- Drag a box to move a stage, also into or out of a `stage.match`; **Move up** and **Move down** in the details panel do the same one step at a time.
- **Add before**, **Add after**, **Add inside** (a `stage.match`) add a stage next to the selected one; **Settings** in the header, then **Add stage**, adds one at the end. A new stage is filled in the form of the chosen type; **empty** starts from code, for every other type.
- A click on a stage opens its form, with **Code** for the text; a type the page does not know shows its text. The metrics of `stage.metrics` and the rules of `stage.truncate` are added and removed in the form. Names and values are rows of a table: a name or value cannot hold a comma there, such a map is edited as code. Changing values in a form of a `stage.match` does not touch its nested stages; with `action` `drop` it cannot have any.
- **Delete** removes the stage. A comment directly above a stage moves and is deleted with it.

These changes are pending until saved: the banner has **Review changes** (the diff of the file, with **Save**), **Undo** (the last change) and **Discard all**. While they are pending, saved text cannot be edited. An added `stage.match` takes further nested stages only after it is saved. An operation that cannot be done is disabled and says why.

## syslog-ng

syslog-ng must forward to this add-on's host name instead of the Promtail one (`syslog("<host>" transport("tcp") port("1514"))`). The host name is shown on the add-on's Info page.

## Troubleshooting

- `ERROR: no *.alloy files`: copy the files to the add-on's config folder.
- `the Alloy config is not valid`: the add-on log shows the line; check with `alloy validate` locally (`python -m unittest tests.test_alloy_configs` in the smart-home repository).
- Two shippers at once (Promtail and this add-on) write every journal line twice: stop one of them.
