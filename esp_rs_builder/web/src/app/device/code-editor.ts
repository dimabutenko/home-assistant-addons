import { Component, ElementRef, OnDestroy, afterNextRender, effect, inject, input, output } from '@angular/core';
import { autocompletion, CompletionContext, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { yaml } from '@codemirror/lang-yaml';
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { lintGutter, linter, setDiagnostics } from '@codemirror/lint';
import { Annotation, EditorState } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { secretCompletion } from './secrets';

export interface Marker {
  from: number;
  to: number;
  severity: 'error' | 'warning';
  message: string;
}

const remote = Annotation.define<boolean>();

// Colours that read on both the light and the dark theme.
const highlight = HighlightStyle.define([
  { tag: tags.propertyName, color: '#4f8fd6' },
  { tag: tags.string, color: '#4c9a52' },
  { tag: [tags.number, tags.bool, tags.null], color: '#c98a2b' },
  { tag: tags.comment, color: '#8a8f98', fontStyle: 'italic' },
  { tag: [tags.meta, tags.keyword, tags.labelName], color: '#b062b8' },
]);

/** Thin Angular wrapper around CodeMirror 6: the text is owned by the page, edits are reported with `edited`. */
@Component({
  selector: 'app-code-editor',
  template: '',
  styles: `
    :host { display: block; height: 100%; min-height: 0; }
    :host ::ng-deep .cm-editor { height: 100%; background: transparent; color: inherit; font-size: 13px; }
    :host ::ng-deep .cm-editor.cm-focused { outline: none; }
    :host ::ng-deep .cm-scroller { font-family: var(--ui-mono, ui-monospace, Consolas, monospace); overflow: auto; }
    :host ::ng-deep .cm-gutters { background: transparent; border-right: 1px solid var(--ui-line); color: var(--ui-muted); }
    :host ::ng-deep .cm-activeLine, :host ::ng-deep .cm-activeLineGutter { background: color-mix(in srgb, currentColor 6%, transparent); }
    :host ::ng-deep .cm-tooltip { background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface); border: 1px solid var(--ui-line); }
  `,
})
export class CodeEditor implements OnDestroy {
  readonly text = input.required<string>();
  readonly markers = input<Marker[]>([]);
  readonly secretNames = input<string[]>([]);
  /** Character range to reveal (selected section), or null. */
  readonly reveal = input<{ from: number; to: number } | null>(null);
  readonly edited = output<string>();

  private view: EditorView | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => this.create());
    effect(() => {
      const text = this.text();
      const v = this.view;
      if (!v) return;
      const old = v.state.doc.toString();
      if (old === text) return;
      const head = Math.min(v.state.selection.main.head, text.length);
      v.dispatch({ changes: { from: 0, to: old.length, insert: text }, selection: { anchor: head }, annotations: remote.of(true) });
    });
    effect(() => {
      this.markers();
      this.applyMarkers();
    });
    effect(() => {
      const r = this.reveal();
      const v = this.view;
      if (!v || !r) return;
      const len = v.state.doc.length;
      const from = Math.min(r.from, len);
      v.dispatch({ selection: { anchor: from, head: Math.min(r.to, len) }, effects: EditorView.scrollIntoView(from, { y: 'start', yMargin: 24 }) });
    });
  }

  private applyMarkers(): void {
    const v = this.view;
    if (!v) return;
    const len = v.state.doc.length;
    v.dispatch(
      setDiagnostics(
        v.state,
        this.markers().map((m) => ({ ...m, from: Math.min(m.from, len), to: Math.min(Math.max(m.to, m.from), len) })),
      ),
    );
  }

  private create(): void {
    const names = () => this.secretNames();
    const complete = (ctx: CompletionContext) => {
      const line = ctx.state.doc.lineAt(ctx.pos);
      const found = secretCompletion(line.text.slice(0, ctx.pos - line.from), names());
      if (!found) return null;
      return {
        from: line.from + found.offset,
        filter: false,
        options: found.options.map((o: { label: string; apply?: string }) => ({ label: o.label, apply: o.apply })),
      };
    };
    this.view = new EditorView({
      parent: this.host.nativeElement,
      state: EditorState.create({
        doc: this.text(),
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          syntaxHighlighting(highlight),
          yaml(),
          lintGutter(),
          linter(null),
          autocompletion({ override: [complete] }),
          keymap.of([...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((t) => t.annotation(remote))) this.edited.emit(u.state.doc.toString());
          }),
          EditorView.contentAttributes.of({ 'aria-label': 'Device YAML' }),
        ],
      }),
    });
    this.applyMarkers(); // the inputs were set before the view existed
  }

  ngOnDestroy(): void {
    this.view?.destroy();
  }
}
