# Tasks

On 2026-12-28 the user had all old open tasks closed at once (09-75, and 30, which was dropped). Their
unfinished checks, if any, were not done then. Task 20 is done by add-on 0.34.0 (smart-home ticket 345).

| # | Task | Status |
|---|---|---|
| 01 | [Backend: parse the pipeline](01-backend-parser.md) | DONE |
| 02 | [UI: component and stage graphs](02-graph-ui.md) | DONE |
| 03 | [Packaging and release 0.3.0](03-release-0.3.0.md) | DONE |
| 04 | [Save backend](04-save-backend.md) | DONE |
| 05 | [Editor UI](05-editor-ui.md): text, comment field, diff, download | DONE |
| 06 | [Move to the add-on config folder, release 0.4.0](06-release-0.4.0.md) | DONE |
| 07 | [Add, remove and reorder stages in the UI](07-stage-operations.md) | DONE |
| 08 | [Remove the `homeassistant_config` mapping, release 0.4.1](08-drop-ha-config-mapping.md) | DONE |
| 09 | [Release 0.5.0: stage operations](09-release-0.5.0.md) | DONE |
| 10 | [Component cards with type, counts and counters, release 0.6.0](10-component-cards.md) | DONE |
| 11 | [Header of the graph page like the Alloy UI](11-header-like-alloy.md) | DONE |
| 12 | [Label rules page: rule tiles and a form](12-rules-page.md) | DONE |
| 13 | [Add, delete, copy and drag rules](13-rules-operations.md) | DONE |
| 14 | [Create label rules from the component graph](14-create-label-rules.md) | DONE |
| 15 | [Create sources, processing and output, with forms](15-create-and-connect.md) | DONE |
| 18 | [Connect and disconnect components](18-connect.md), before 16 | DONE |
| 16 | [Delete a component](16-delete-component.md) | DONE |
| 19 | [Complete forms for the sources](19-source-forms.md) | DONE |
| 17 | [Explain what is what: hints](17-hints.md), before 15 | DONE |
| 21 | [A click on a block opens its form](21-click-opens-form.md), before 20 | DONE |
| 20 | [Receive device syslog without the syslog-ng add-on](20-replace-syslog-ng.md), low priority | DONE |
| 22 | [Forms for the processing stages, part 1](22-stage-forms.md) | DONE |
| 23 | [Forms for the processing stages, part 2](23-stage-forms-flat.md) | DONE |
| 24 | [Forms for metrics and truncate](24-stage-forms-blocks.md) | DONE |
| 25 | [Dropped lines on the stage tiles](25-stage-drop-counters.md) | DONE |
| 26 | [Dry run of relabel rules](26-dry-run-rules.md) | DONE |
| 27 | [Dry run of stages: backend](27-dry-run-stages-backend.md) | DONE |
| 28 | [Dry run of stages: UI](28-dry-run-stages-ui.md) | DONE |
| 29 | [Option `live_debugging`](29-live-debugging-option.md) | DONE |
| 30 | [Raw fields scheme: generate and compare](30-raw-scheme-compare.md): dropped by the user | DONE |
| 31 | [Own Alloy build: live debugging for every source](31-patched-alloy.md) | DONE |
| 32 | [Capture real lines for the dry runs](32-capture-lines.md) | DONE |
| 33 | [Spike: a sample of lines through the stage dry run](33-sample-run-spike.md) | DONE |
| 34 | [Sample dry run: backend](34-sample-run-backend.md) | DONE |
| 35 | [Sample dry run: page](35-sample-run-ui.md) | DONE |
| 36 | [Sample dry run: before and after a change](36-sample-run-compare.md) | DONE |
| 37 | [Stage sections and match results: model](37-stage-sections-model.md) | DONE |
| 38 | [Angular front end: skeleton, build and CSP](38-angular-skeleton.md) | DONE |
| 39 | [Angular front end: spike of the component graph](39-angular-graph-spike.md) | DONE |
| 40 | [Angular front end: the pipeline page, read-only](40-angular-pipeline-page.md) | DONE |
| 41 | [Angular front end: component forms and saving](41-angular-forms-save.md) | DONE |
| 42 | [Angular front end: add, connect, disconnect, delete](42-angular-add-connect-delete.md) | DONE |
| 43 | [Angular front end: the stage page](43-angular-stage-page.md) | DONE |
| 44 | [Angular front end: the rules page](44-angular-rules-page.md) | DONE |
| 45 | [Angular front end: the switch and the removal of React](45-switch-to-angular.md) | DONE |
| 46 | [Stage list: cards without code, no tree mode](46-stage-list-cards.md) | DONE |
| 47 | [Forms: the shared frame and the stage forms](47-stage-forms-look.md) | DONE |
| 48 | [Forms: components, rules, add block, text and review](48-other-forms-look.md) | DONE |
| 49 | [Selector builder of stage.match](49-selector-builder.md) | DONE |
| 50 | [A beginning of a line from a sample line](50-variant-from-sample-line.md) | DONE |
| 51 | [Regex blocks: the model](51-regex-block-model.md) | DONE |
| 52 | [Block editor: the window](52-regex-editor-window.md) | DONE |
| 53 | [Block editor: matching on lines](53-editor-matching.md) | DONE |
| 54 | [Block editor: a block from a selection](54-editor-block-from-selection.md) | DONE |
| 55 | [Block editor: the other regex fields](55-editor-other-regex-fields.md) | DONE |
| 56 | [Block editor: the selector](56-editor-selector.md) | DONE |
| 57 | [The "?" inside the fields](57-hints-inside-fields.md) | DONE |
| 58 | [Release 0.31.0: the block editor](58-release-block-editor.md) | DONE |
| 59 | [Spike: record debug streams, replay lines](59-debug-record-spike.md) | DONE |
| 60 | [Alloy patch 3: no crash on closing a debug stream](60-debug-stream-crash-patch.md) | DONE |
| 61 | [Spike: live debugging of every stage](61-stage-debug-spike.md) | DONE |
| 62 | [Alloy patch 4: live debugging of every stage](62-step-debug-patch.md) | DONE |
| 63 | [Release 0.31.1: Alloy at patch level 2](63-release-patch-level-2.md) | DONE |
| 64 | [Debugger page: record and step through real lines](64-debugger-page.md) | DONE |
| 65 | [Debugger: the recorder in the backend](65-debug-recorder.md) | DONE |
| 66 | [Debugger: the model and the page with view B](66-debug-page.md) | DONE |
| 67 | [Debugger: view A, the flow](67-debug-flow-view.md) | DONE |
| 68 | [Debugger: the breakpoint](68-debug-breakpoint.md) | DONE |
| 69 | [Release 0.32.0: the debugger page](69-release-debugger.md) | DONE |
| 70 | [Debugger: the relabel rules and the path of a line](70-debug-path.md) | DONE |
| 71 | [Alloy patch 5: nanoseconds in the source messages](71-source-time-patch.md) | DONE |
| 72 | [Replay of relabel rules](72-relabel-replay.md) | DONE |
| 73 | [Debugger: path, source streams and join in the recorder](73-debug-path-recorder.md) | DONE |
| 74 | [Debugger: the path in the model and view B](74-debug-path-page.md) | DONE |
| 75 | [Debugger: the path in view A](75-debug-path-flow.md) | DONE |
| 76 | [Release 0.33.0: the path of a line](76-release-debug-path.md) | DONE |
| 77 | [Reusable blocks: the expander](77-blocks-expander.md) | DONE |
| 78 | [Reusable blocks: the backend API](78-blocks-backend.md) | DONE |
| 79 | [Reusable blocks: cards in the stage list](79-blocks-stage-list.md) | DONE |
| 80 | [Reusable blocks: add a place and edit its values](80-blocks-add.md) | DONE |
| 81 | [Reusable blocks: make a block from stages](81-blocks-make.md) | DONE |
| 82 | [Reusable blocks: change and delete a definition](82-blocks-edit-definition.md) | DONE |
| 83 | [Reusable blocks: the debugger](83-blocks-debugger.md) | DONE |
| 84 | [Release 0.35.0: reusable blocks](84-release-blocks.md) | DONE |
| 85 | [Reusable blocks of the user's pipeline: prepare on a copy](85-blocks-of-the-pipeline.md) | DONE |
| 86 | [A block inside stage.match is expanded (0.35.1)](86-nested-block-in-match.md) | DONE |
| 87 | [The add-on opens on the pipeline page (0.36.0)](87-open-on-our-page.md) | DONE |
| 88 | [Details of a component in the panel](88-component-details.md) | DONE |
| 89 | [Live debugging of any component](89-live-debugging-view.md) | DONE |
| 90 | [Rates on every line of the pipeline graph](90-graph-line-rates.md) | DONE |
| 91 | [Remove the Alloy UI](91-remove-alloy-ui.md) | DONE |
| 92 | [Live data through Ingress (0.36.1)](92-streams-through-ingress.md) | DONE |
| 93 | [The running Alloy on the pages of processors and rules (0.36.2)](93-running-on-pages.md) | DONE |
| 94 | [No nginx log noise for normal use (0.36.3)](94-nginx-log-noise.md) | DONE |
| 95 | [Heartbeat in the live debugging stream (patch 6)](95-debug-stream-heartbeat.md) | DONE |
| 96 | [Keep the lines while Loki is down (WAL, patch 7)](96-keep-lines-during-loki-outage.md) | DONE |
| 97 | [The debugger keeps only the stepper](97-debugger-stepper-only.md) | DONE |
