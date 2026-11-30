import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * Selectable tile (component or board picker). Design rule 4: a tile without a description keeps the compact height,
 * a tile with one grows only as much as the text needs.
 */
@Component({
  selector: 'app-tile',
  imports: [MatIconModule],
  template: `
    @if (icon()) {
      <mat-icon class="icon">{{ icon() }}</mat-icon>
    }
    <span class="text">
      <span class="title">{{ title() }}</span>
      @if (description()) {
        <span class="desc">{{ description() }}</span>
      }
    </span>
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 12px;
      box-sizing: border-box;
      min-height: 44px;
      padding: 8px 12px;
      border: 1px solid var(--ui-line);
      border-radius: 8px;
      background: var(--ui-panel-2);
      cursor: pointer;
    }
    :host(:hover) { border-color: var(--mat-sys-primary); }
    :host(.selected) { border-color: var(--mat-sys-primary); background: var(--mat-sys-primary-container); }
    .icon { flex: none; width: var(--ui-icon); height: var(--ui-icon); font-size: var(--ui-icon); color: var(--ui-muted); }
    .text { display: flex; flex-direction: column; min-width: 0; }
    .title { font-size: var(--ui-text-body); font-weight: 500; }
    .desc { font-size: var(--ui-text-caption); color: var(--ui-muted); line-height: 1.35; }
  `,
})
export class Tile {
  readonly title = input.required<string>();
  readonly description = input('');
  readonly icon = input('');
}
