// The icons of the page: own inline SVG, drawn with strokes on a 24 px grid.
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

const PATHS = {
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 .9-1 1.7M12 17h.01',
  close: 'M6 6l12 12M18 6 6 18',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4M13.5 6.5l4 4',
  // The step buttons of the debugger.
  first: 'M7 6v12M18 6l-7 6 7 6',
  back: 'M15 6l-6 6 6 6',
  step: 'M9 6l6 6-6 6',
  nextChange: 'M6 6l6 6-6 6M13 6l6 6-6 6',
  nextBreakpoint: 'M5 6l6 6-6 6M17.5 9.5a2.5 2.5 0 1 0 .01 0',
  // Small circles: a dot of one stroke is too faint.
  more: 'M12 4.5a.5.5 0 1 0 .01 0M12 11.5a.5.5 0 1 0 .01 0M12 18.5a.5.5 0 1 0 .01 0',
};

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="paths[name()]" /></svg>`,
  styles: `
    :host { display: inline-flex; }
    svg { width: var(--icon-size, 24px); height: var(--icon-size, 24px); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  `,
})
export class Icon {
  readonly name = input.required<keyof typeof PATHS>();
  protected readonly paths = PATHS;
}
