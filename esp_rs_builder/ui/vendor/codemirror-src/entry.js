// Facade over CodeMirror 6 for the builder UI. Bundled once by esbuild into ../codemirror.js (see ../README.md).
import { autocompletion, closeBrackets, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { yaml } from '@codemirror/lang-yaml';
import { bracketMatching, defaultHighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { lintGutter, linter, setDiagnostics } from '@codemirror/lint';
import { Compartment, EditorState, Annotation } from '@codemirror/state';
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';

const remote = Annotation.define();

/**
 * Create a YAML editor in `parent`.
 * Options: `doc`, `onChange(text)` (user edits only), `completions(context)` (optional CodeMirror completion source).
 * Returns {getText, setText, setDiagnostics, setCompletions, focus}.
 */
export function createEditor({ parent, doc = '', onChange = () => {}, completions = null }) {
  const completion = new Compartment();
  const source = (ctx) => (completions ? completions(ctx) : null);
  let current = source;
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        yaml(),
        lintGutter(),
        linter(null), // diagnostics are pushed with setDiagnostics()
        completion.of(autocompletion({ override: [(ctx) => current(ctx)] })),
        keymap.of([...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && !u.transactions.some((t) => t.annotation(remote))) onChange(u.state.doc.toString());
        }),
        EditorView.contentAttributes.of({ 'aria-label': 'Device YAML' }),
      ],
    }),
  });
  return {
    getText: () => view.state.doc.toString(),
    /** Replace the whole text without calling onChange (keeps the selection when it still fits). */
    setText(text) {
      const old = view.state.doc.toString();
      if (old === text) return;
      const head = Math.min(view.state.selection.main.head, text.length);
      view.dispatch({ changes: { from: 0, to: old.length, insert: text }, selection: { anchor: head }, annotations: remote.of(true) });
    },
    /** diags: [{from, to, severity: 'error'|'warning'|'info', message}] with character offsets. */
    setDiagnostics(diags) {
      const len = view.state.doc.length;
      const list = diags.map((d) => ({ ...d, from: Math.min(d.from, len), to: Math.min(Math.max(d.to, d.from), len) }));
      view.dispatch(setDiagnostics(view.state, list));
    },
    setCompletions(fn) {
      current = fn || source;
    },
    focus: () => view.focus(),
  };
}
