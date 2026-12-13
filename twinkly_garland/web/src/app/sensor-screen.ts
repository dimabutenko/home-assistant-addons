// The sensor of one setting on a phone: a sheet from the bottom, under the preview of the page.
import { Component, computed, inject } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { t } from './i18n';
import { SensorPanel } from './sensor';
import { Store } from './store';

@Component({
  selector: 'app-sensor-screen',
  imports: [MatButtonModule, MatIconModule, SensorPanel],
  template: `
    <div class="head">
      <span class="title">{{ title() }}</span>
      <button matIconButton type="button" (click)="ref.dismiss()" [attr.aria-label]="t('Close')"><mat-icon>close</mat-icon></button>
    </div>
    @if (store.open(); as slot) { <app-sensor [slot]="slot" /> }`,
  styles: `
    :host { display: block; }
    .head { position: sticky; top: -8px; z-index: 2; display: flex; align-items: center; gap: 8px; margin-top: -8px; padding: 4px 0;
      background: var(--mat-sys-surface-container-low); }
    .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: var(--mat-sys-title-medium); }`,
})
export class SensorScreen {
  protected store = inject(Store);
  protected ref = inject<MatBottomSheetRef<SensorScreen>>(MatBottomSheetRef);
  protected readonly t = t;
  readonly title = computed(() => { const s = this.store.open(); return s ? this.store.slotLabel(s) : ''; });
}
