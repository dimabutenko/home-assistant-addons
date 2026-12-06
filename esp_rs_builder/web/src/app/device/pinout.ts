import { Component, computed, input } from '@angular/core';
import { BoardSchema } from '../api/types';
import { buildPinout, kindLabel } from './pinout-logic';

/**
 * Read-only drawing of a board's pins (GPIO pins, power / ground pins, solder pads), driven by the board schema
 * (`pins[].ui`, `fixed[]`). The USB-C connector is at the top.
 */
@Component({
  selector: 'app-pinout',
  template: `
    @if (model(); as m) {
      <svg [attr.viewBox]="'0 0 ' + m.width + ' ' + m.height" role="img" [attr.aria-label]="'Pinout of ' + board()?.label">
        <rect class="body" [attr.x]="m.body.x" [attr.y]="m.body.y" [attr.width]="m.body.w" [attr.height]="m.body.h" rx="6" />
        <rect class="usb" [attr.x]="m.body.x + m.body.w / 2 - 22" [attr.y]="m.body.y" width="44" height="22" rx="3" />
        <text class="usb-t" [attr.x]="m.body.x + m.body.w / 2" [attr.y]="m.body.y + 15" text-anchor="middle">USB-C</text>
        @for (i of m.items; track i.key) {
          <g class="pin" [class]="i.kind">
            <title>{{ i.hint }}</title>
            <circle [attr.cx]="i.cx" [attr.cy]="i.cy" r="6" />
            <text
              class="label"
              [attr.x]="i.side === 'left' ? i.cx - 12 : i.cx + 12"
              [attr.y]="i.cy + (i.sub ? -1 : 4)"
              [attr.text-anchor]="i.side === 'left' ? 'end' : 'start'"
            >{{ i.label }}</text>
            @if (i.sub) {
              <text
                class="sub"
                [attr.x]="i.side === 'left' ? i.cx - 12 : i.cx + 12"
                [attr.y]="i.cy + 9"
                [attr.text-anchor]="i.side === 'left' ? 'end' : 'start'"
              >{{ i.sub }}</text>
            }
          </g>
        }
      </svg>
      <div class="legend">
        @for (k of m.legend; track k) {
          <span class="entry"><span class="dot" [class]="k"></span>{{ kindName(k) }}</span>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    svg { display: block; width: 100%; max-width: 360px; margin: 0 auto; height: auto; }
    .body { fill: var(--ui-panel-2); stroke: var(--ui-line); stroke-width: 1.5; }
    .usb { fill: var(--ui-line); }
    .usb-t { font-size: 9px; fill: var(--ui-muted); }
    .label { font-size: 11px; font-weight: 500; fill: currentColor; }
    .sub { font-size: 8px; fill: var(--ui-muted); }
    .gpio circle, .dot.gpio { fill: var(--mat-sys-primary); }
    .pad circle, .dot.pad { fill: var(--mat-sys-tertiary, #b26a00); }
    .power circle, .dot.power { fill: var(--mat-sys-error); }
    .ground circle, .dot.ground { fill: var(--ui-muted); }
    .reset circle, .dot.reset, .other circle, .dot.other { fill: var(--mat-sys-secondary); }
    .legend { display: flex; flex-wrap: wrap; gap: 4px 14px; justify-content: center; margin-top: 8px; font-size: var(--ui-text-caption); color: var(--ui-muted); }
    .entry { display: inline-flex; align-items: center; gap: 6px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  `,
})
export class Pinout {
  readonly board = input<BoardSchema | null>(null);
  protected readonly model = computed(() => buildPinout(this.board()));
  protected kindName = kindLabel;
}
