// The side panel: the text of a component, read-only. The parts that can be explained are underlined and say what they are.
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { createComponent } from '../../ui/src/model/component.ts';
import { explain } from '../../ui/src/model/explain.ts';
import type { Component as Block } from '../../ui/src/model/graph.ts';
import { TipFor } from './tooltip.ts';

/** Removes the indentation that the block has inside its file (the first line starts at the block itself). */
function dedent(raw: string): string {
  const lines = raw.split('\n');
  const indent = /^[ \t]*/.exec(lines[lines.length - 1])![0];
  return lines.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n');
}

@Component({
  selector: 'app-details',
  imports: [TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'details', role: 'complementary', '[attr.aria-label]': 'block().id' },
  template: `
    <button type="button" class="close" aria-label="Close" (click)="closed.emit()">×</button>
    <h2>{{ block().id }}<button type="button" class="hint" [appTip]="hint()" [attr.aria-label]="'Hint: ' + block().id">?</button></h2>
    <p class="where">{{ block().file }}:{{ block().line }}</p>
    @if (block().comment) { <p class="comment">{{ block().comment }}</p> }
    <pre>@for (part of parts(); track $index) {<span [class.term]="part.hint" [appTip]="part.hint" [attr.tabindex]="part.hint ? 0 : null">{{ part.text }}</span>}</pre>
  `,
})
export class Details {
  readonly block = input.required<Block>();
  readonly closed = output<void>();
  protected readonly hint = computed(() => createComponent(this.block()).hint);
  // The text of the component, not the object: a reload with the same text keeps the elements and the focus.
  private readonly text = computed(() => dedent(this.block().raw));
  protected readonly parts = computed(() => {
    const text = this.text();
    let at = 0;
    const parts: { text: string; hint?: string }[] = [];
    for (const { from, to, hint } of explain(text)) {
      parts.push({ text: text.slice(at, from) }, { text: text.slice(from, to), hint });
      at = to;
    }
    parts.push({ text: text.slice(at) });
    return parts;
  });
}
