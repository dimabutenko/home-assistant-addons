// The "?" of the side panels, beside a control or, as a `matSuffix`, inside its field. The tooltip opens it on a click
// or a tap because of the class.
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Icon } from './icon.ts';
import { TipFor } from './tooltip.ts';
import type { Tip } from './tooltip.ts';

@Component({
  selector: 'app-help',
  imports: [Icon, MatButtonModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button matIconButton type="button" class="hint" [appTip]="tip()" [attr.aria-label]="'Hint: ' + about()">
    <app-icon name="help" /></button>`,
  styles: `:host { display: inline-flex; flex: none; pointer-events: auto; }`,
})
export class Help {
  readonly tip = input.required<string | Tip | undefined>();
  /** What the hint is about, for the name of the button. */
  readonly about = input.required<string>();
}
