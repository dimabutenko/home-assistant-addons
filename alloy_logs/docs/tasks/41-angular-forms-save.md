# 41 — Angular front end: component forms and saving

**Goal:** in `web/`, an existing component can be changed by its form or as text, checked as a diff and saved, as the
React page does it.

## Scope
- Side panel of the graph page. Open (click, Enter, tap): the form if the type is `configurable`, else the text.
  Buttons switch between **Settings** (form) and **Source** (text); the text has **Edit**.
- Components with an own page (`loki.process`, relabel): the tile opens the same panel, so their settings and text can
  be edited until their pages are ported. The `#/process/<id>` and `#/rules/<id>` routes stay "not ported yet".
- Form, built from the declaration (`Block.fields`, `slots`, `missing`, `validate`, `disabled`, `warnings`): comment;
  text, number, multi-line and expression inputs; choice (`options`); map table; references (tick boxes for
  `ForwardField`, a choice list for one, choices from `Wiring.choices`); empty-string box; nested blocks with add and
  remove, recursively.
- Text editor: comment and code (`openElement`), as `Editor.tsx`.
- Review and save, one flow for form and text: line diff (`diffLines`), size limit (`sizeProblem`), `PUT api/file`
  (`saveBody`). **Save** only on the diff; **Back** keeps the input. 409 offers **Discard and reload**; a failed request
  says that the result is unknown; other errors show the backend message as preformatted text.
- Unsaved input: the panel cannot be closed or replaced (banner "Save or discard the changes first."), **Discard** in the
  panel, `beforeunload`. The 5 s refresh must not touch the input or the version it is based on: the form keeps the file
  as it was opened.
- After a save: the panel closes, the data is read again (health once more after 5 s), a banner names the file.
- `pipeline.editable` false: inputs are off, no **Edit**, no save.

Out (the next task): add, connect, disconnect, delete. Out (later tasks): stages, rules, dry runs.

## Constraints
- No change to the released add-on, the backend or `ui/`. A change needed in `ui/src/model/` is made with its test and
  keeps the React page working.
- Byte building, validation and writing come from `ui/src/model/` (`writeBlock`, `openElement`, `sameForm`, `complete`,
  `formOf`, `newChild`); `web/` has inputs and flow only. No branch on a component type name in `web/`.
- Labels and hints from `ui/src/model/controls.ts` and the declarations.
- Angular Material inputs. New dependency: `@angular/forms` 22.3.4 (MIT, a peer dependency of `@angular/material`),
  listed explicitly in `package.json`.
- CSP as in `ARCHITECTURE.md`; relative URLs; file contents are never logged.

## Verification
- `cd web && npm run build`; `cd ui && npm test && npm run build`.
- `docs/tasks/40-check/` copied to `41-check/` and extended: the backend with `-editable`, the local Alloy 1.23.0 for
  validate and a copy of configs; headless Edge through nginx with the CSP, light and dark, 390 px wide:
  - change a field and a comment, review, save: only those bytes differ in the file;
  - a text edit with a syntax error (422); a file changed in between (409);
  - add and remove a nested block; change a reference; unsaved input survives a refresh and blocks another tile;
  - the backend without `-editable`; no CSP violation (open choice lists and hints too).

## Definition of Done
The checks pass, the user has seen the forms, index and handoff updated.

## As built (2026-12-26)
- `web/src/`: `panel.ts` (replaces `details.ts`), `forms.ts` (block form, text form), `inputs.ts` (fields, map, nested
  blocks), `save.ts` (review, edit flow), `unsaved.ts`.
- The text button is labelled **Code**, the label of `controls.ts`, not "Source".
- Form fields are `outline`: at density -2 Material hides the label of a filled field.
- "A default chosen for an absent attribute is no change" applies to choice lists only. The React page applies it to
  typed fields too and empties an input whose text becomes the default.
- After a save the data is read at once; the health follows with the 5 s refresh, there is no extra read.
- `docs/tasks/41-check/` uses ports 12410-12412 and needs the local Alloy (`$ALLOY`, default the installed 1.23.0).

## Verification results
Windows: `web` build (1.09 MB, 234 kB transferred); `ui` 111 tests and build; `tests/test_addon.py`. `41-check` in
headless Edge through nginx with the CSP, the backend and Alloy 1.23.0 `validate` (the reload is faked), light and dark,
390 px for the forms: the list of the spec, and the backend without `-editable`; no CSP violation. The console shows the
missing `favicon.ico` and the expected 409 and 422. The script at times hung on a navigation of headless Edge; a read of
the page before leaving it stops that, the cause is not found. Not verified: a real touch device, a screen reader, a
real Alloy reload, the Docker build, HA ingress; typing by real key events (the check sets the values).
