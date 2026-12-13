// The live preview of the effect.
import { Component, computed, inject } from '@angular/core';
import { Leds } from './leds';
import { Store } from './store';

@Component({
  selector: 'app-preview',
  imports: [Leds],
  templateUrl: './preview.html',
  styles: `
    :host { display: block; padding-bottom: 8px; }
    app-leds { --leds-max: 26vh; }
    :host-context(main.columns) app-leds { --leds-max: calc(100dvh - 180px); }`,
})
export class Preview {
  protected store = inject(Store);
  readonly frames = computed(() => [this.store.frame()]);
}
