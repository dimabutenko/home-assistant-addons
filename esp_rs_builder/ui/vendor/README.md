# vendor

- `esptool-js.js` — `esptool-js` **0.7.1** (npm, Apache-2.0), the package's self-contained ES module `bundle.js`, unmodified. Licence: `esptool-js.LICENSE`.
- Update: `npm pack esptool-js@<version>`, copy `bundle.js`, bump the version here and in `HANDOFF.md`.
- `codemirror.js` — **CodeMirror 6** YAML editor, one self-contained ES module produced once with `esbuild` 0.28.2 from `codemirror-src/entry.js` (task 13). Pinned packages (exact versions in `codemirror-src/package.json` and `package-lock.json`): `@codemirror/state` 6.7.6, `view` 6.44.2, `commands` 6.11.2, `language` 6.13.1, `lint` 6.9.8, `autocomplete` 6.20.4, `lang-yaml` 6.1.3. All MIT, see `codemirror.LICENSE`. The add-on image needs no `npm`; the bundle is a committed artifact.
  - Rebuild: `cd ui/vendor/codemirror-src && npm ci && npm run build`, commit the new `codemirror.js`, update the versions here and in `HANDOFF.md`. `node_modules/` is git-ignored.
  - API (the facade in `entry.js`): `createEditor({parent, doc, onChange, completions})` -> `{getText, setText, setDiagnostics, setCompletions, focus}`. `setCompletions` is the hook for the `!secret` autocomplete of task 14.
  - sha256 of the committed `codemirror.js`: `493a5a2df347fe55fbc5a6d8e163da4bddcccd4a2c8295b54395d8a6bb40e2ce` (a rebuild with a different esbuild/platform may differ byte-wise).
