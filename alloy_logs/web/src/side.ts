// The frame of a side panel that is not the one of a saved component: title, place, close button.
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

@Component({
  selector: 'app-side',
  imports: [TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'details', role: 'complementary', '[attr.aria-label]': 'heading()' },
  template: `
    @if (!unsaved.dirty()) { <button type="button" class="close" aria-label="Close" (click)="closed.emit()">×</button> }
    <h2>{{ heading() }}@if (hint()) {<button type="button" class="hint" [appTip]="hint()" [attr.aria-label]="'Hint: ' + heading()">?</button>}</h2>
    @if (where()) { <p class="where">{{ where() }}</p> }
    <ng-content />
  `,
})
export class Side {
  readonly heading = input.required<string>();
  readonly where = input('');
  readonly hint = input<string | undefined>(undefined);
  readonly closed = output<void>();
  protected readonly unsaved = inject(Unsaved);
}
