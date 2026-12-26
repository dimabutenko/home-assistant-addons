// The frame of a side panel that is not the one of a saved component: title, place, the buttons of the head, close.
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Help } from './help.ts';
import { Icon } from './icon.ts';
import { Unsaved } from './unsaved.ts';

@Component({
  selector: 'app-side',
  imports: [Help, Icon, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'details', role: 'complementary', '[class.stage-panel]': 'pinned()', '[attr.aria-label]': 'heading()' },
  template: `
    <div class="side-head">
      <div class="titles">
        <h2>{{ heading() }}</h2>
        @if (where()) { <p class="where">{{ where() }}</p> }
      </div>
      <ng-content select="[head]" />
      @if (hint()) { <app-help [tip]="hint()" [about]="heading()" /> }
      @if (!unsaved.dirty()) {
        <button matIconButton type="button" class="close" aria-label="Close" (click)="closed.emit()"><app-icon name="close" /></button>
      }
    </div>
    <ng-content />
  `,
})
export class Side {
  readonly heading = input.required<string>();
  readonly where = input('');
  readonly hint = input<string | undefined>(undefined);
  /** true: the buttons of the form stay at the bottom of the panel. */
  readonly pinned = input(false);
  readonly closed = output<void>();
  protected readonly unsaved = inject(Unsaved);
}
