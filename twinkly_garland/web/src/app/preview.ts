// The live preview of the effect.
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';
import { lightPreview, toggleLightPreview } from './theme';

@Component({
  selector: 'app-preview',
  imports: [Leds, MatButtonModule, MatIconModule],
  templateUrl: './preview.html',
  styles: `
    :host { display: block; padding-bottom: 8px; }
    app-leds { --leds-max: 26vh; }
    .bg { position: absolute; top: 0; right: 0; }
    :host-context(main.columns) app-leds { --leds-max: calc(100dvh - 180px); }`,
})
export class Preview {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly light = lightPreview;
  protected readonly toggle = toggleLightPreview;
  readonly frames = computed(() => [this.store.frame()]);
}
