// A change that the page works out itself (a line drawn or removed, a component taken out): the diff, then the save.
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { BUTTONS, LINES } from '../../ui/src/model/controls.ts';
import type { ComponentEdge } from '../../ui/src/model/graph.ts';
import type { Removal } from '../../ui/src/model/wiring.ts';
import { Data } from './data.ts';
import { Review } from './save.ts';
import { Side } from './side.ts';
import { TipFor } from './tooltip.ts';

export type Change =
  | { kind: 'connect'; from: string; to: string }
  | { kind: 'line'; line: ComponentEdge }
  | { kind: 'delete'; id: string };

/** The page makes a new one for another change. */
@Component({
  selector: 'app-change',
  imports: [MatButtonModule, Review, Side, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side [heading]="heading()" (closed)="closed.emit()">
      <p>{{ about() }}</p>
      @if (notes().length) { <ul>@for (note of notes(); track note) { <li>{{ note }}</li> }</ul> }
      @if (outcome(); as result) {
        @if (change().kind === 'line' && !asked()) {
          <div class="actions">
            <button mat-stroked-button type="button" class="disconnect" [appTip]="disconnect.hint('')" (click)="asked.set(true)">
              {{ disconnect.label }}</button>
          </div>
        } @else if ('reason' in result) {
          <p class="failure">{{ result.reason }}</p>
        } @else {
          <app-review #step [changes]="result.changes" [ready]="true" (saved)="saved.emit($event)" (reload)="reload.emit()">
            <button mat-button type="button" class="cancel" [disabled]="step.busy()" (click)="closed.emit()">Cancel</button>
          </app-review>
        }
      }
    </app-side>
  `,
})
export class ChangePanel {
  readonly change = input.required<Change>();
  readonly closed = output<void>();
  /** The names of the saved files. */
  readonly saved = output<string>();
  readonly reload = output<void>();
  private readonly data = inject(Data);
  protected readonly disconnect = BUTTONS.disconnect;
  protected readonly asked = signal(false);
  // The files as they were when the panel was opened: their hashes belong to the texts that are changed.
  private readonly wiring = this.data.wiring();

  /** Undefined: nothing can be changed. */
  protected readonly outcome = computed(() => {
    if (!this.data.pipeline()?.editable) return undefined;
    const change = this.change();
    if (change.kind === 'connect') return this.wiring.connect(change.from, change.to);
    return change.kind === 'line' ? this.wiring.disconnect(change.line) : this.wiring.remove(change.id);
  });
  protected readonly notes = computed(() => {
    const outcome = this.outcome();
    return outcome && 'notes' in outcome ? (outcome as Extract<Removal, { notes: string[] }>).notes : [];
  });
  protected readonly heading = computed(() => ({ connect: 'Connect', line: 'Connection', delete: 'Delete' })[this.change().kind]);
  protected readonly about = computed(() => {
    const change = this.change();
    if (change.kind === 'connect') return `${change.from} → ${change.to}`;
    if (change.kind === 'delete') return change.id;
    const { source, target, data } = change.line;
    return LINES[data ? 'data' : 'config'].hint(source, target);
  });
}
