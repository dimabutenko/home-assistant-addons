// The live preview with its garland: which one, play, stop.
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';

@Component({
  selector: 'app-preview',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, Leds],
  templateUrl: './preview.html',
  styles: `
    :host { display: block; }
    app-leds { --leds-max: 26vh; }
    .controls { min-height: 56px; }
    @media (min-width: 900px) { app-leds { --leds-max: calc(100vh - 160px); } }`,
})
export class Preview {
  protected store = inject(Store);
  protected readonly t = t;
  readonly frames = computed(() => [this.store.frame()]);
}
