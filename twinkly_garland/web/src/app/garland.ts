// "Preview on": the garland every picture is drawn on; Play goes to it.
import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { t } from './i18n';
import { Store } from './store';

@Component({
  selector: 'app-garland',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  template: `
    @if (store.devices().length > 1) {
      <button matButton type="button" [matMenuTriggerFor]="garlands" [attr.aria-label]="t('Preview on') + ': ' + store.device()">
        {{ store.device() }} <mat-icon iconPositionEnd>arrow_drop_down</mat-icon>
      </button>
    } @else { <span>{{ store.device() }}</span> }
    <mat-menu #garlands="matMenu">
      @for (d of store.devices(); track d) {
        <button mat-menu-item type="button" (click)="store.setDevice(d)">{{ d }} ({{ t(store.data()!.shapes[d]) }})</button>
      }
    </mat-menu>`,
  styles: `
    :host { display: block; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: var(--mat-sys-title-medium); }
    button { max-width: 100%; }`,
})
export class Garland {
  protected store = inject(Store);
  protected readonly t = t;
}
