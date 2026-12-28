// The page of a relabel component: its rules in the order of execution. A rule is dragged within the list.
import { CdkDrag, CdkDropList } from '@angular/cdk/drag-drop';
import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { placeBeside } from './model/chain.ts';
import { BUTTONS } from './model/controls.ts';
import { RULE_HINT, Rule } from './model/rule.ts';
import { Running } from './detail.ts';
import { Editor } from './editor.ts';
import { TipFor } from './tooltip.ts';

@Component({
  selector: 'app-rules',
  imports: [CdkDrag, CdkDropList, MatButtonModule, Running, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'rules kind-rules' },
  template: `
    <h2>{{ heading() }}</h2>
    @if (editor.componentId(); as id) { <app-running bar [componentId]="id" /> }
    <h3><b>Rules</b><button type="button" class="hint" [appTip]="hint" aria-label="Hint: Rules">?</button></h3>
    <ol cdkDropList [cdkDropListDisabled]="!editor.operable()" (cdkDropListDropped)="drop($event)">
      @for (row of rows(); track row.key) {
        <li cdkDrag cdkDragLockAxis="y" [cdkDragStartDelay]="delay" [class.added]="row.key < 0">
          <button type="button" class="pick" [class.selected]="row.key === selected()" [attr.aria-current]="row.key === selected()"
            (click)="picked.emit(row.key)">
            <i>{{ $index + 1 }}</i>
            <strong>{{ row.title }}</strong>
            <code>{{ row.summary }}</code>
            @if (row.key < 0) { <span>new, not saved</span> }
            @if (row.comment) { <span>{{ row.comment }}</span> }
          </button>
        </li>
      }
    </ol>
    @if (!rows().length) { <p class="where">No rules.</p> }
    @if (editor.operable()) {
      <button mat-stroked-button type="button" class="add-rule" [appTip]="addRule.hint('')" (click)="add.emit()">
        + {{ addRule.label }}</button>
    }
  `,
})
export class Rules {
  /** The key of the rule that the side panel shows. */
  readonly selected = input<number | undefined>(undefined);
  readonly picked = output<number>();
  readonly add = output<void>();
  protected readonly editor = inject(Editor);
  protected readonly addRule = BUTTONS.addRule;
  protected readonly hint = RULE_HINT;
  /** On a touch screen a rule is held before it moves, so that a swipe scrolls the list. */
  protected readonly delay = { touch: 300, mouse: 0 };

  protected readonly heading = computed(() => {
    const block = this.editor.opened()?.block.data;
    return block ? `${block.name} "${block.label}"` : '';
  });

  protected readonly rows = computed(() => {
    const chain = this.editor.chain();
    if (!chain) return [];
    return chain.blocks(this.editor.tree()).map((data) => {
      const rule = new Rule(data);
      return { key: data.start, title: rule.title, summary: rule.summary(), comment: data.comment.split('\n')[0] };
    });
  });

  protected drop({ previousIndex, currentIndex }: CdkDragDrop<unknown>) {
    const rows = this.rows();
    const tree = this.editor.tree();
    const dragged = rows[previousIndex].key;
    const place = placeBeside(tree, dragged, rows[currentIndex].key, currentIndex > previousIndex);
    if (place) this.editor.apply(this.editor.chain()!.move(tree, dragged, place));
  }
}
