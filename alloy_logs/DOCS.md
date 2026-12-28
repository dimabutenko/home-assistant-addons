# Alloy Logs

Runs [Grafana Alloy](https://grafana.com/docs/alloy/latest/) v1.23.0 as the log shipper of the Home Assistant host, in an own build (`v1.23.0+alloylogs.3`, see Live debugging). The add-on is for aarch64 only. It replaces the Promtail add-on (Promtail is end of life, the last release is 3.5.8).

The add-on contains no pipeline. It runs every `*.alloy` file of the config folder, by default the add-on's own one (`/config` inside the add-on; on the host it is the folder `*_alloy_logs` among the add-on config folders, reachable with the Samba or an editor add-on). The files on Home Assistant are the master copy: before copying files over them from elsewhere, download them from the graph page. The files of this installation:

| File | What it does |
|---|---|
| `00-write.alloy` | `loki.write` to `LOKI_URL` |
| `10-journal.alloy` | reads the host journal (`JOURNAL_PATH`) |
| `20-journal-pipeline.alloy` | masks secrets, sets the labels `site/device/source/service_name` |
| `30-syslog.alloy` | listens on UDP 5514 (BSD syslog), sets `device`/`site` by sender |
| `40-push.alloy` | HTTP Loki push input on port 3500 for SMHUB, Host Monitor and the camera add-on (`producer`/`name` labels in, final labels out, secrets masked) |

## Options

| Option | Default | Meaning |
|---|---|---|
| `loki_url` | `http://71dadad1-grafana-loki:3100/loki/api/v1/push` | Loki push URL, passed to the files as the environment variable `LOKI_URL` |
| `config_dir` | `/config` | folder with the `*.alloy` files; saving from the UI works only for the default |
| `log_level` | `info` | Alloy log level (written as an extra `logging` block; do not put one in your files) |
| `live_debugging` | `true` | Live debugging of components. The entries are shown as they enter and leave a component, so also before masking. A `livedebugging` block in your files wins over the option |

## Live debugging

The stock Alloy shows the entries of the syslog source but not of the journal and HTTP push sources, so the add-on runs Alloy 1.23.0 with its own patches (`alloy-patches/`), which also stop Alloy from crashing when a live debugging stream is closed under load. The pages of `loki.source.journal`, `loki.source.syslog` and `loki.source.api` then show each entry with its labels before (`Original`) and after (`Mapped`) `relabel_rules`; the journal and push pages also show the entries that the rules drop.

## Debugger

**Debugger** in the top bar, or the link on the stage page of a `loki.process`, shows real lines going through the stages of one `loki.process`. It needs `live_debugging`.

- A line is followed from its source when `forward_to` leads from a `loki.source.journal`, `.syslog` or `.api` to the `loki.process`, directly or through `loki.relabel`. Before the stages come the labels the source read and then every relabel rule with the labels before and after; a rule opens in the editor. The add-on replays the rules itself and marks a line where its result differs from Alloy's. Any other component in between ends the path, and the page names it.
- **Record** starts collecting the lines as they arrive, **Stop** ends it; **Clear** forgets the lines. The list has the newest first, with how each line ended. Check several lines to see them side by side; the field above the list filters by text.
- **First**, **Back**, **Step** and **Next change** (keys: arrows, Home) move through the stages. **Flow** shows the stages as cards with what came into the current one and what went out, **Stepper** shows the stage tree and, for the current stage, the line and a table of labels, extracted values, structured metadata and time before and after.
- The stages of a place of a reusable block are framed (**Flow**) or follow a row with its title (**Stepper**). Steps and the breakpoint count the stages of the definition; **Open in editor** goes to the place for a stage of a definition.
- A line ends as `out`, `dropped at <stage>`, `joined into <line>` (`stage.multiline`), `running` or `incomplete` (part of its steps is missing). With a path it can also be `dropped by <component> rule <n>`, or `not arrived` (seen at the source, no rule dropped it, no stage saw it). A line whose source message was lost begins at `Input`, marked `source not seen`. The syslog source forwards a line even when its own rules drop it; such a rule is marked. Alloy does not report a drop: the page concludes it from a line that stays silent short of the last stage.
- **Breakpoint** is one condition on a stage: a line reaches it, the line reaching it matches an expression (RE2), or the line is dropped there. The first line that meets it is opened and the list stops following; **Next breakpoint** goes through the marked lines, **Arm again** waits for another. The log flow is not paused.
- One recording at a time, of at most 16 MiB (the oldest lines leave first) and 30 minutes. It also ends when the stages are reloaded. **Record** is refused while the files are newer than the running Alloy.
- Lines are shown as they enter the stages, so also before masking. They are kept in memory only, never written to disk or to the log, and are gone after a restart of the add-on.
- Only new lines are recorded: a pasted line or an older one from the journal cannot be walked.

## What it reads / writes

- Reads the host journal (`journald: true`) and the config folder; writes to the config folder only when you save in the UI. It has no access to the HA config folder. Port 5514/udp (syslog) and port 3500/tcp (push input) are published on the HA host.
- Sends logs only to Loki. Without a `wal` block, lines that wait for Loki are dropped after about 8 minutes of retries or on a restart (see "Keeping lines while Loki is down"). Position of the journal reader: `/data/alloy`; previous versions of saved files (10 per file): `/data/backups`. **+ Add block** creates new `*.alloy` files in the config folder.
- The page and health: port 12345 inside the add-on network (the watchdog uses `/-/ready`).

## Pipeline graph

The add-on opens on the page "Pipeline graph" (path `/pipeline/`). The stock Alloy UI is not reachable: of Alloy the add-on serves only what the page reads, `/-/ready`, `/-/healthy` and `/metrics`. The page draws the files of `config_dir`: the components and the references between them. A card shows the kind, title and label of a component, the number of stages or label rules, the health Alloy reports, "sends nowhere" when its log lines reach no `loki.write`, and for the syslog, journal and HTTP push sources and the Loki output the lines per second (from the Alloy metrics, read every 5 seconds). A solid line carries log lines; a dashed one only means that a component uses the rules or another value of another. A label on a line says how much passed over it per second, counted over the last 5 seconds; it works also with `live_debugging` off. There is no label while nothing passes, and on the lines of components without live debugging (for example the File Reader and the Docker Reader). The number on a line from the journal or the HTTP push source includes the entries that its `relabel_rules` drop. A dashed line shows a number only for discovered targets, when Alloy discovers them anew. The toolbar sets the direction (top to bottom or left to right), zooms and fits the view; there are a minimap and a legend. Pointing at a card or a line, or its keyboard focus, says what it is (on touch: the `?` of a card). The canvas is one tab stop: the arrows move over cards and lines, Enter opens one.

A click on a `loki.process` or a relabel component opens its page (see Stages and Label rules); a click on any other card opens a panel with its form, or its text for a type without one. A banner appears when the files changed after the add-on started (Alloy still runs the previous version).

Below the form or the text, the panel of a component shows **In the running Alloy**, read every 5 seconds: the health with its time and message (for an unhealthy component, why), and three folded parts, **Arguments in effect** (as evaluated, without the default values), **Exports** and **Debug info** (for example the files a File Reader reads and its position in them). Passwords and other secrets show as `(secret)`, as Alloy reports them; a value the files hold as plain text stays plain. The stage page of a `loki.process` and the page of a relabel component, which open instead of the panel, show the same above their stages or rules.

**Live debugging** in that part of the panel opens a page with the live debugging stream of the component (sources, `loki.process`, relabel components and the others Alloy can debug; `loki.write` has none): the messages as Alloy writes them, newest first, with **Stop**/**Start**, **Clear** and a text filter. It needs `live_debugging`. The stream runs only while the page is open and not stopped; the newest 500 messages (at most 2 million characters) are kept in the browser only. The entries are shown as they enter and leave a component, so also before masking.

## Adding a block
**Hints.** A `?` next to a card, a block, a field or a group of buttons says what it is: point at it, focus it with the keyboard or tap it; Esc closes the hint. In the text of a component or stage the underlined names say what a setting or a reference is.

**+ Add block** on the component graph asks for the type (listed by kind), then opens its form. The types are Label Rules (`loki.relabel`), Journal Reader, Syslog Receiver, HTTP Receiver, Docker Discovery, Docker Reader, File Finder, File Reader, Processor and Loki Output. Their `forward_to` (a list to tick) and `relabel_rules` are chosen from the blocks that fit. An existing block has the same form (Label Rules and Processor: the **Settings** button in the top bar of its page), with **Form | Code** (the text of the block; **Edit** there changes it) and **Delete** below the form; settings without a field stay as they are in the file. There are no fields for passwords and tokens: use `password_file`, or edit the text. Only the ports 3500/tcp and 5514/udp are published: another listener, also the gRPC server of an HTTP receiver, is reachable by other add-ons only. The add-on has no access to the Docker of the host, so the Docker types work only with a Docker daemon over the network. The File Reader and File Finder see only the files of this add-on (`/config` is its config folder). Experimental settings (`raw` syslog, the Cisco extensions) have no field. The label must be a new identifier; the component gets its own file `<type>.<label>.alloy`, and an existing file is never overwritten. **Used by the source** (optional) sets `relabel_rules` of that source to the new rules in the same save: the source applies them itself, the lines still go where its `forward_to` says. A source that already used other rules is disconnected from them; their block stays, unconnected. A source whose `relabel_rules` is not a reference to one component cannot be chosen. **Review changes** shows the diff of all files, **Save** applies all of them or none. The page of new rules or of a new processor opens after the save.

## Deleting a component
**Delete** is in the panel of a component (click its card; Label Rules and Processor: **Settings** in the top bar of its page). The panel lists what gets disconnected and shows the diff of every file; **Save** applies all of it or nothing. The block goes with the comment directly above it. References to it are taken out: an item of `forward_to` (the list may stay empty), the `relabel_rules` line, and `targets`, which become `[]` where the block needs them. The file of the block is removed when nothing but blank space is left; a file with another block or a separate comment stays. A reference that is part of an expression such as `concat(...)`, or sits in a block of a type without declared settings, blocks the removal: the message names the block, the file and the line. Removed and changed files are backed up like any saved file.

## Connecting
Drag from the dot where lines leave a block to the dot where they enter another one. From the keyboard: on a block press `C`, choose the target with the arrows, press Enter. Only matching blocks connect: log lines or metrics to a receiver (`forward_to`), rules to a source (`relabel_rules`), discovered targets to a block that reads them (`targets`). To disconnect, open a line (click, tap or Enter) and press **Disconnect**. Every change shows its diff, then **Save** writes it; only the file of the referring block changes. New rules or targets replace the ones the block used; their block stays. `concat(...)` or another expression is changed in the text. Dragging between the dots does not work by touch.

## Editing
**Edit** next to a text (**Code** in a form shows the text) opens the comment and the source text of a component or a stage. **Review changes** shows the diff, **Save** is there. The whole folder is checked with `alloy validate`, the old file is backed up, the new one is written and Alloy reloads; if the reload fails, the old file is restored. A save is refused when the file changed since the page loaded it. Errors that only show at run time (for example a taken port) are not rolled back: the component turns red. **Download** gives a zip of all config files.

### Label rules
The page of a relabel component lists its rules, numbered in the order they run. A click on a rule opens its panel: the comment and every field; an empty field means the default shown in it, a list is typed as chips and a `true`/`false` field is a switch. Fields the chosen action does not allow are off, and a value in them is removed on save. A value that is not a literal (for example `sys.env("...")`) is marked as an expression and edited as written. **Review changes** and **Save** work as for text; only the changed attributes are rewritten. Drag a rule to move it (on a touch screen: hold it first), or use the arrows in the head of its panel; the menu there has **Add before**, **Add after** and **Copy**, and **Delete** is below the form. **Add rule** is below the list. A new or copied rule says **new, not saved** and its form has **Apply** instead of the diff. These changes are pending like those of stages (see below). **Settings** in the top bar has the form of the component.

### Stages
The page of a `loki.process` lists its stages from top to bottom in the order they run, one card per stage: its type and, below it, its comment (hover to read a long one). A `stage.match` has an arrow that opens its nested stages; closed, its card says how many there are, and `drops lines` if it drops them. Dropped lines since the start of Alloy are counted on the cards of the stages and under the list.

- A click on a stage opens its panel. Its head has the type, the file and line, arrows that move the stage, a menu (**Add before**, **Add after**, **Add inside**), `?` and close; **Delete** is below the form. **Form | Code** switches between the form and the text (**Edit** there changes it); a type the page does not know shows its text. The form is cards: the comment, then the settings by meaning; its buttons stay at the bottom of the panel. A list is typed as chips (Enter or a comma adds one), a `true`/`false` setting is a switch. The metrics of `stage.metrics` and the rules of `stage.truncate` are added and removed in the form. Names and values are rows of a table: a name or value cannot hold a comma there, such a map is edited as code. Changing values in the form of a `stage.match` does not touch its nested stages; with `action` `drop` it cannot have any. The pencil in its `selector` opens it as conditions (see **Block editor**).
- **Move up** and **Move down** move a stage among its neighbours. A stage cannot be moved into or out of a `stage.match` here: change the text.
- **Add before**, **Add after**, **Add inside** (a `stage.match`) add a stage next to the selected one; **Add stage** below the list adds one at the end. A new stage is filled in the form of the chosen type; **empty** starts from code, for every other type.
- **Delete** removes the stage. A comment directly above a stage moves and is deleted with it. Comments are shown in the panel only.

These changes are pending until saved: the banner has **Review changes** (the diff of the file, with **Save**), **Undo** (the last change) and **Discard all**. While they are pending, saved text cannot be edited. An added `stage.match` takes further nested stages only after it is saved. An operation that cannot be done is disabled and says why.

### Reusable blocks
A block is a named piece of a `loki.process` with parameters. The files of `config_dir` hold a short `stage.use`; the add-on puts the stages of the definition in its place in the copy that Alloy runs, so these files do not run in a plain Alloy.

```
stage.use "app_log" {                  // in a loki.process or a stage.match
  containers = `{container_name="app"}`
  max_lines  = 64
  slot "before_levels" {               // own stages of this place
    stage.decolorize {}
  }
}
```

The definition is `<config_dir>/blocks/app_log.stages`: stages as Alloy text. The name is a small letter followed by small letters, digits and `_`.

```
// title: App log
// param: containers Containers
// param: max_lines Most lines of one entry

stage.match {
  selector = "${containers}"

  // if: max_lines
  stage.multiline {
    firstline = "^\\d{4}-"
    max_lines = "${max_lines}"
  }

  stage.slot "before_levels" {}
}
```

- `// title:` is the name the page shows; `// param: <name> <label>` declares a parameter, which must be used. `"${name}"` as a whole string is replaced by the value as written (string, number or `true`/`false`); inside a longer string the value is escaped for its place.
- `// if: <name>` above a stage: it exists only when the parameter is given, not empty and not `false`. A parameter is optional when every stage that holds it has this line; one that stands in such lines only is a switch.
- `stage.slot "<name>" {}` marks where a place may put stages of its own.
- Values are written in the place itself. A definition holds no `stage.use`, neither does a slot.

In the page, **Add stage** lists the definitions under **Blocks** (not inside a slot). The panel of a place has one field per parameter: a parameter that fills a selector or a regular expression has its **Block editor** window, one that fills a number takes a number, a switch parameter is a switch, the others are text. An empty value removes the line. A place without a usable definition is edited as text. **Detach** replaces a place with the stages it stands for. A new block shows its slots after it is saved.

**Make block** (below the stages) makes a definition from stages you already have. Mark one stage, or several which follow each other, then **New block from …**. The panel lists the places of the same `loki.process` which are like them, and what differs between the places as parameters, each with a name, a label and **optional**. A stage which some places lack becomes optional, with a switch if no value of its own can tell. Stages which only some places have can be kept in a slot. A place is replaced only if the block gives exactly its stages there, comments and layout aside; the others show the first difference and are left as they are. Comments inside a replaced place are lost, except those of slot stages; the panel lists them. One **Save** writes the new definition and the pipeline.

A block has a page of its own, opened from its name under the stage list or by **Edit the definition, for all places** on a place. It has the parameters (add, label, remove), the places that use the block, and the stages of the definition with the same forms and operations as a pipeline. A new required parameter is asked for every place in the review; removing a parameter writes one value into the definition in its place. There is no control for the `// if:` line: write it in the comment of the stage. The review shows how the stages that Alloy runs change, then the files; **Save** writes them together. **Delete the block** puts its stages into every place and removes the definition; it is off while the block has changes. While it has changes, the other pages cannot change files.

**Going back** to an earlier version of the add-on: it does not know `stage.use` and the config will not load. **Detach** every place, or delete the blocks, before.

### Block editor
The pencil inside a regex field (`expression`, `firstline`, the `regex` of a label rule and of the stages) opens the expression as a chain of blocks, left to right.

- **Add** opens a searchable list of blocks: text, digits and other character runs, any text, line start and end, word boundary, one of words, one of variants, captured piece, and the presets **Date and time**, **Exception line** and **Line does not start with**. A click on a block shows its settings, **Move left**, **Move right** and **Delete**.
- The result is written below and can be typed there. What the blocks cannot say (for example `(?i:...)` around a part of the expression, or variants nested deeper than two levels) stays text, with the reason.
- **Try it on lines**: paste lines, or take them **From the log** (in a `loki.process` stage without `source`; needs `live_debugging`). The window says which lines match and what is captured, and for `stage.replace` shows the line after the replacement. The add-on matches them with Go regular expressions (RE2), as Alloy does; the lines are not stored or logged.
- Select a piece of a checked line to add it as a block: exactly this text, a number, a word or any text.
- A label rule's `regex` has to match the whole value.
- **Apply** changes the field only when the expression differs; the change is saved as any other. After a change, only **Cancel** and **Apply** close the window.

The selector of `stage.match` has the same kind of window: conditions on labels (`=`, `!=`, `=~`, `!~`) and on the line (matches, does not match, ignore case), which must all hold, each line condition as blocks. A checked line says whether it passes and which condition fails. A selector with `or` or `ip()` is edited as text.

## Syslog

The devices send BSD syslog (RFC3164, UTC time) to port 5514/udp of the HA host. The listener needs `syslog_format = "rfc3164"`, `use_incoming_timestamp = true` and `rfc3164_default_to_current_year = true`. syslog-ng is not needed: stop it, both use port 5514.

## Troubleshooting

- `ERROR: no *.alloy files`: copy the files to the add-on's config folder.
- `the Alloy config is not valid`: the add-on log shows the line; check with `alloy validate` locally (`python -m unittest tests.test_alloy_configs` in the smart-home repository).
- Two shippers at once (Promtail and this add-on) write every journal line twice: stop one of them.

## Keeping lines while Loki is down

Add to `loki.write` (file `00-write.alloy`):

```alloy
loki.write "default" {
  endpoint {
    url = "..."
    max_backoff_retries = 0 // never give up on a batch
  }
  wal {
    enabled         = true
    max_segment_age = "96h" // the longest outage that is covered
  }
}
```

Keep your own `url` and other settings. Every line is then written to `/data/alloy/loki.write.<label>/` before it is sent. What to expect:

- The log is kept for `max_segment_age`, whether the lines were sent or not: about 30-60 MB for 96 hours at 16 000 to 46 000 lines a day.
- Loki must accept lines that old: its `reject_old_samples_max_age` (168 hours by default) has to be longer than the outage.
- After a restart the lines of the last 10 minutes or so are sent again; Loki stores each of them once. If they are more than an hour behind newer lines of the same stream, Loki answers 400 and Alloy logs the batch as dropped, although the new lines of that batch are stored.
- A restart may log `error tailing WAL` once, or `failed to flush all queues during shutdown` while Loki is down.
- If nothing was ever sent since the log was turned on, a restart reads only the newest part of it.
- The log is not part of add-on backups.
