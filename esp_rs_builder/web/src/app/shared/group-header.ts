import { Component, input } from '@angular/core';

/**
 * Header of a group of tiles (design rule 3): visually stronger and larger than the tiles inside it.
 * Use it for `SENSOR`, `SWITCH`, ... groups and for section titles of a form.
 */
@Component({
  selector: 'app-group-header',
  template: `
    <h3>{{ title() }}</h3>
    @if (count() !== null) {
      <span class="count">{{ count() }}</span>
    }
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      padding: 0 4px;
      border-bottom: 2px solid var(--mat-sys-primary);
      margin: 16px 0 8px;
    }
    h3 {
      margin: 0;
      font-size: var(--ui-text-title-lg);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .count { font-size: var(--ui-text-min); color: var(--ui-muted); }
  `,
})
export class GroupHeader {
  readonly title = input.required<string>();
  readonly count = input<number | null>(null);
}
