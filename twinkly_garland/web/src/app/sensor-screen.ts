// The sensor of one setting on its own screen, with the preview, so "try by hand" is seen.
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatToolbarModule } from '@angular/material/toolbar';
import { t } from './i18n';
import { Leds } from './leds';
import { SensorPanel } from './sensor';
import { Store } from './store';

@Component({
  selector: 'app-sensor-screen',
  imports: [MatButtonModule, MatDialogModule, MatIconModule, MatToolbarModule, Leds, SensorPanel],
  template: `
    <mat-toolbar>
      <button matIconButton mat-dialog-close type="button" [aria-label]="t('Back')"><mat-icon>arrow_back</mat-icon></button>
      <span class="title">{{ title() }}</span>
    </mat-toolbar>
    <div class="preview"><app-leds [layout]="store.layout()" [frames]="frames()" /></div>
    <mat-dialog-content>
      @if (store.open(); as slot) { <app-sensor [slot]="slot" /> }
    </mat-dialog-content>`,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; }
    mat-toolbar { flex: none; gap: 8px; padding: 0 8px; }
    .title { overflow: hidden; text-overflow: ellipsis; font: var(--mat-sys-title-medium); }
    .preview { flex: none; padding: 0 8px 8px; }
    app-leds { --leds-max: 18vh; }
    mat-dialog-content { flex: 1; max-height: none; }
    @media (max-height: 500px) { .preview { display: none; } }`,
})
export class SensorScreen {
  protected store = inject(Store);
  protected readonly t = t;
  readonly frames = computed(() => [this.store.frame()]);
  readonly title = computed(() => { const s = this.store.open(); return s ? this.store.slotLabel(s) : ''; });
}
