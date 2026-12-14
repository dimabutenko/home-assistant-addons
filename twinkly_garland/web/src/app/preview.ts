// The live preview of the effect.
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';
import { previewColor, setPreviewColor } from './theme';

@Component({
  selector: 'app-preview',
  imports: [Leds, MatButtonModule, MatIconModule],
  templateUrl: './preview.html',
  styles: `
    :host { display: block; padding-bottom: 8px; }
    app-leds { --leds-max: 26vh; }
    .bg { position: absolute; top: 0; right: 0; }
    .picker { position: absolute; top: 40px; right: 8px; width: 0; height: 0; opacity: 0; border: 0; padding: 0; }
    :host-context(main.columns) app-leds { --leds-max: calc(100dvh - 180px); }
    :host-context(main.columns.under-sheet) app-leds { --leds-max: 34dvh; }`,
})
export class Preview {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly color = previewColor;
  protected readonly setColor = setPreviewColor;
  readonly frames = computed(() => [this.store.frame()]);
}
