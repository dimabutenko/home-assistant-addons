# 05 — Editor UI

**Goal:** from the graph page a component or a stage can be edited as text, with its comment in a separate field, checked as a diff
and saved; the config files can be downloaded.

## Scope
`ui/` (new `model/edit.ts`, `model/diff.ts`, `Editor.tsx`; `App.tsx`, `Details.tsx`, `usePipeline.ts`, `model/api.ts`,
`style.css`, `model/model.test.ts`), `backend/` (`commentStart`, the download endpoint, tests), `nginx.conf` (body size),
`tests/test_addon.py`.
Not here: stage forms, create/rename/delete of files, syntax highlighting, `map: rw`, AppArmor, version and CHANGELOG (06).

## UI
- The details panel gets an **Edit** button when `editable` is true. It works for what the panel shows now: a component (including
  `loki.process` through **Source**) or a stage.
- Edit mode has two plain `textarea` fields: **Comment** (without `//`) and **Code** (the block, without its indentation).
- To add, remove or reorder stages, edit the whole `loki.process` component.
- **Review changes** shows a line diff of the whole file (changed lines with 3 lines of context). **Save** is only on that view;
  **Back** returns to the fields. Both are off while nothing changed, the code is empty or the file would exceed 512 KiB.
- While there are unsaved changes, clicks on other nodes do not replace the panel, navigation keeps it open, and closing needs
  **Discard** (an inline button, no `confirm()` dialogs). `beforeunload` is set as well.
- After a successful save the panel closes, the pipeline and health are loaded again (health once more after 5 s) and a notice
  names the saved file and says that run-time errors show as a red component.
- On an error the text stays in the fields and the backend message is shown as preformatted text. For 409 there is also
  **Discard and reload**. If the request itself fails, the message says that the result is unknown and to reload.
- **Download** (header): a zip of all config files. Shown also when editing is off.

## Building the new file (`model/edit.ts`)
The new content is the old `source` with the comment range and the element range replaced; nothing else changes.
- `start`, `end` and `commentStart` are **byte** offsets: splice the UTF-8 bytes, not the JavaScript string.
- A field that was not edited keeps its original bytes.
- Indentation (the whitespace before `start` on its line) is removed for editing only if every following line is empty, or starts
  with it and has more after it. Otherwise the code is shown as it is. On save it is added back to non-empty lines. This keeps
  multi-line strings intact; the diff shows exactly what is written.
- A `textarea` returns LF: an edited field is written with CRLF if the file uses CRLF.
- An edited comment is written as `// line` (an empty line as `//`) with the indentation of the element. An emptied comment removes
  its lines; a new one is inserted directly above the element.
- If something else precedes the element on its line, the comment field is off.

## Backend and nginx
- Components and stages get `commentStart`: the byte offset of the line start of the first comment line above the element, or of
  the element's own line when there is no comment. The UI does not look for comments itself.
- `GET /api/download`: `application/zip`, `Content-Disposition: attachment; filename="alloy-config.zip"`, `no-store`. It holds the
  regular `*.alloy` files of the config folder, byte for byte; no symlinks, hidden files or `zz-logging.alloy`. Go standard library.
- `nginx.conf`: `client_max_body_size 4m` for `/pipeline/api/` (the backend accepts about 3 MiB of JSON; the default is 1 MiB).

## Constraints
- No new dependencies. CSP `default-src 'self'`, relative URLs only.
- File contents are never logged.

## Verification
- `npm test && npm run build`. Tests of `edit.ts` and `diff.ts`: unchanged input gives identical bytes; non-ASCII text before and
  inside the element; CRLF; tabs; a multi-line string; comment added, changed and removed; element on a shared line.
- `go vet ./... && go test ./...`: `commentStart` (none, several lines, blank line between, CRLF), the zip content.
  `python tests/test_addon.py`.
- On Windows with local Alloy 1.23.0, the built backend and the built UI served with the same paths and CSP, in headless Edge:
  edit a stage and its comment, save, compare the file bytes; a syntax error (422); a file changed in between (409); download.
  Then the user looks at the page.
- On HA only in 06: saving, and whether the Ingress panel frame allows the download.

## Definition of Done
Checks green, what did not run is listed in `HANDOFF.md`. Not released.
