// The operations on one block of the chain: move, add, copy, delete. One that cannot be done is off and says why.
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { locate } from '../../ui/src/model/chain.ts';
import type { Place, Result } from '../../ui/src/model/chain.ts';
import { BUTTONS } from '../../ui/src/model/controls.ts';
import type { Control } from '../../ui/src/model/controls.ts';
import { Editor } from './editor.ts';
import { TipFor } from './tooltip.ts';

interface Operation {
  control: Control;
  /** undefined: there is nothing to do. */
  result?: Result;
  run: () => void;
}

@Component({
  selector: 'app-operations',
  imports: [MatButtonModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="actions operations">
      @for (operation of operations(); track operation.control.label) {
        <button mat-stroked-button type="button" [appTip]="operation.control.hint(noun())"
          [disabled]="!operation.result || !!$any(operation.result).reason" (click)="operation.run()">
          {{ operation.control.label }}</button>
      }
    </div>
    @for (reason of reasons(); track reason) { <p class="failure">{{ reason }}</p> }
  `,
})
export class Operations {
  /** The key of the block in the tree of the editor. */
  readonly key = input.required<number>();
  /** The block is not there any more. */
  readonly gone = output<void>();
  /** The place for a new block. */
  readonly addAt = output<Place>();
  /** The key of the copy. */
  readonly copied = output<number>();
  private readonly editor = inject(Editor);
  protected readonly noun = computed(() => this.editor.chain()?.kind.noun ?? '');

  protected readonly operations = computed<Operation[]>(() => {
    const chain = this.editor.chain();
    const tree = this.editor.tree();
    const found = locate(tree, this.key());
    if (!found || !chain) return [];
    const { item, parent, index, siblings } = found;
    const key = item.key;
    const run = (result: Result) => () => {
      this.editor.apply(result);
      if ('tree' in result && !locate(result.tree, key)) this.gone.emit();
    };
    const move = (control: Control, to: number, side: Place['side']): Operation => {
      const result = to < 0 || to >= siblings.length ? undefined : chain.move(tree, key, { parent, index: to, side });
      return { control, result, run: run(result!) };
    };
    const probe = { comment: '', code: `${chain.kind.noun} {}` };
    const add = (control: Control, place: Place): Operation =>
      ({ control, result: chain.add(tree, place, probe), run: () => this.addAt.emit(place) });
    const copy = (): Operation => {
      const result = chain.copy(tree, key);
      return {
        control: BUTTONS.copy, result,
        run: () => { if ('tree' in result && !this.editor.apply(result)) this.copied.emit(result.key); },
      };
    };
    const removal = chain.remove(tree, key);
    return [
      move(BUTTONS.moveUp, index - 1, 'before'),
      move(BUTTONS.moveDown, index + 1, 'after'),
      add(BUTTONS.addBefore, { parent, index, side: 'before' }),
      add(BUTTONS.addAfter, { parent, index: index + 1, side: 'after' }),
      ...(item.data && chain.kind.holds(item.data)
        ? [add(BUTTONS.addInside, { parent: key, index: item.children.length, side: 'after' })] : []),
      ...(chain.kind.copies ? [copy()] : []),
      { control: BUTTONS.remove, result: removal, run: run(removal) },
    ];
  });
  protected readonly reasons = computed(() =>
    [...new Set(this.operations().flatMap(({ result }) => (result && 'reason' in result ? [result.reason] : [])))]);
}
