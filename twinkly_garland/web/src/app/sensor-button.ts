// The sensor of a slot that has no slider (colours, the jump): its name, or the way to pick one.
import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { t } from './i18n';
import { Store } from './store';

@Component({
  selector: 'app-sensor-button',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button [matButton]="bind() ? 'tonal' : 'outlined'" type="button" (click)="store.open.set(slot())">
      <mat-icon>sensors</mat-icon> {{ name() }}
    </button>`,
  styles: `
    :host { display: block; padding-block: 8px; }
    button { max-width: 100%; height: auto; min-height: 40px; padding-block: 8px; overflow-wrap: anywhere; }`,
})
export class SensorButton {
  protected store = inject(Store);
  readonly slot = input.required<string>();
  readonly bind = computed(() => this.store.item()!.bind[this.slot()]);
  readonly name = computed(() => {
    const s = this.bind()?.sensor;
    return s ? this.store.entityName(s.entity) + (s.attribute ? ' · ' + s.attribute : '') : t('Pick a sensor');
  });
}
