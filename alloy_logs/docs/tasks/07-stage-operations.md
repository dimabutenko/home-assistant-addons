# 07 — Add, remove and reorder stages

**Goal:** on the stage page of a `loki.process`, stages can be moved by drag and drop, added and deleted without editing the
whole component as text. Any number of changes is collected, shown as one diff of the file and saved once.

## Scope
`ui/` (new `model/chain.ts`, `model/templates.ts`; `model/layout.ts`, `StageGraph.tsx`, `App.tsx`, `Details.tsx`,
`Editor.tsx`, `style.css`, `model/model.test.ts`).
No backend, nginx or `run.sh` change: `PUT /api/file` already takes the whole new file.
Not here: stage forms, version, CHANGELOG and DOCS (they go with the release task).

## UI
- When `editable` is true, a stage is dragged to another place: inside its chain, into a `stage.match` or out of it. The place
  where it would land is marked; a drop anywhere else puts it back. A stage cannot be dropped into itself.
- The panel of a stage gets **Move up**, **Move down**, **Add before**, **Add after** and **Delete**.
- **Add inside** on a `stage.match` and **Add stage** on the `loki.process` panel (**Source**) append to the end of that chain,
  also when it is empty.
- Adding opens a type list (replace, match, multiline, regex, template, structured_metadata, static_labels, labels, label_drop,
  empty) and the **Comment** and **Code** fields filled from the template of the type. With "empty" the user writes the block.
- The graph shows the pending state at once. A bar shows **Review changes**, **Undo** and **Discard all**; **Save** is only on
  the diff. Pending changes count as unsaved (same guard as unsaved text).
- While changes are pending, the text of saved stages and components cannot be edited (save or discard first). The text of an
  added, unsaved stage can be changed. Nothing can be put inside an added `stage.match` before it is saved.
- Errors (403, 409, 422, 502) behave as in task 05 and keep the pending changes. A move can fail `alloy validate` or change what
  the pipeline does (a stage that needs a value extracted by an earlier one); the UI does not check the order.

## Building the new file (`model/chain.ts`)
The file is edited in the browser as a whole: the model is built once from the parsed file, operations change the model, and the
new content is assembled from the original pieces. The rules of 05 apply: byte offsets, everything outside the touched lines
stays byte for byte, CRLF is kept.
- A stage's **lines** are: from `commentStart` to the end of the line of its closing brace, including a `//` comment behind the brace.
- A comment separated from the stage by a blank line is not part of it and stays where it is, as do arguments between stages.
- **Delete:** the stage's lines are removed. If that leaves two blank lines in a row, or a blank line directly after `{` or before
  `}`, one blank line is removed too.
- **Add:** next to a stage, with its indentation, separated by a blank line if the stages of that chain are. Into an empty chain:
  before the closing brace of the parent block, one level deeper (the file's indent unit, a tab if it cannot be told).
- **Move:** delete from the old place and add at the new one, with the indentation of the new level. A stage with a string that
  spans several lines is not moved to another level.
- An operation is off, with a reason in the panel, when it cannot be done by whole lines: something else shares a line with the
  stage, or the braces of an empty parent are on one line.

## Constraints
- No new dependencies. CSP `default-src 'self'`, relative URLs only. File contents are never logged.
- Templates contain only arguments that `alloy validate` of the pinned Alloy version accepts; no made-up defaults.

## Verification
- `npm test && npm run build`. Tests of `chain.ts`: move there and back gives identical bytes; several operations in one result;
  comments travel with the stage and free comments stay; trailing comment; blank lines; add before, after and into an empty
  chain; move into and out of `stage.match`; undo; CRLF; tabs; non-ASCII text; a multi-line string keeps its content; the
  refused cases.
- `python tests/test_addon.py`.
- On Windows with local Alloy 1.23.0: `alloy validate` accepts each template inside a `loki.process`; with the built backend and UI
  behind the same paths and CSP, in headless Edge: drag, delete and add, one save, compare the file bytes; a move that validate rejects
  (422) leaves the file untouched. Then the user looks at the page.
- On HA only after the release.

## Definition of Done
Checks green, what did not run is listed in `HANDOFF.md`. Not released.
