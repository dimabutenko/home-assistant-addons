// One setting with a slider that a sensor can drive, and its sensor panel when open.
import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { Help } from './help';
import { t } from './i18n';
import { SensorPanel } from './sensor';
import { Store } from './store';

@Component({
  selector: 'app-setting',
  imports: [MatButtonModule, MatIconModule, MatSliderModule, Help, SensorPanel],
  template: `
    <div class="row">
      <span class="grow row">{{ label() }} <app-help [keys]="help()" [title]="label()" /></span>
      <button [matButton]="bind() ? 'tonal' : 'text'" type="button" (click)="toggle()" [attr.aria-expanded]="isOpen()">
        <mat-icon>sensors</mat-icon> {{ sensorName() }}
      </button>
    </div>
    @if (pushed(); as p) { <div class="muted">{{ p }}</div> }
    @if (bind(); as b) {
      <div class="muted">{{ t('follows the sensor: {from} to {to}', { from: b.from, to: b.to }) }}</div>
    } @else if (spec(); as s) {
      <div class="row">
        <mat-slider class="grow" [min]="s.lo" [max]="s.hi" [step]="s.step">
          <input matSliderThumb [value]="s.value" (valueChange)="set($event)" [attr.aria-label]="label()">
        </mat-slider>
        <span class="value">{{ shown() }}</span>
      </div>
    }
    @if (isOpen()) { <app-sensor [slot]="slot()" /> }`,
  styles: `
    :host { display: block; margin-bottom: 8px; }
    .value { min-width: 44px; text-align: right; }`,
})
export class Setting {
  private store = inject(Store);
  readonly slot = input.required<string>();
  readonly label = input.required<string>();
  readonly help = input.required<string | string[]>();
  protected readonly t = t;

  readonly spec = computed(() => this.store.slider(this.slot()));
  readonly shown = computed(() => String(+Number(this.spec()?.value ?? 0).toFixed(3)));
  readonly bind = computed(() => this.store.item()!.bind[this.slot()]);
  readonly isOpen = computed(() => this.store.open() === this.slot());
  readonly sensorName = computed(() => this.bind()?.sensor.entity.split('.')[1].replace(/_/g, ' ').slice(0, 24) ?? t('sensor'));
  readonly pushed = computed(() => {
    const p = this.store.pusher(this.slot());
    if (!p) return '';
    const b = this.store.item()!.bind[p];
    return t('jumps to {value} when {entity} jumps', { value: b.push_to, entity: b.sensor.entity });
  });

  toggle() { this.store.open.set(this.isOpen() ? null : this.slot()); }

  set(v: number) {
    this.store.change(item => {
      const [id, key] = this.slot().split('.');
      if (!key) { item.brightness = v; return; }
      const ly = item.layers.find(l => l.id === id)!;
      const reading = ly.readings?.find(r => r.id === key);
      if (reading) reading.level = v;
      else if (key === 'opacity' || key === 'base') ly[key] = v;
      else ly.params[key] = v;
    });
  }
}
