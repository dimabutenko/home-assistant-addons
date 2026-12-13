// One setting as one block: its name, "?", the sensor button, and the slider or what the sensor does with it.
import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { Fine, shortValue } from './fine';
import { Help } from './help';
import { t } from './i18n';
import { Store } from './store';

@Component({
  selector: 'app-setting',
  imports: [MatButtonModule, MatIconModule, MatSliderModule, Fine, Help],
  template: `
    <div class="row nowrap">
      <span class="label">{{ label() }}</span> <app-help [keys]="help()" [title]="label()" />
      <span class="grow"></span>
      @if (!bind()) { <span class="value">{{ shown() }}</span> }
      <button matIconButton [class.on]="bind()" type="button" (click)="open()"
              [attr.aria-label]="t('Sensor') + ': ' + label()"><mat-icon>sensors</mat-icon></button>
    </div>
    @if (bind(); as b) {
      <button matButton="tonal" type="button" class="bound" (click)="open()">{{ sensorName() }}: {{ b.from }} → {{ b.to }}</button>
    } @else if (spec(); as s) {
      <mat-slider class="full" [min]="s.lo" [max]="s.hi" [step]="s.step" discrete [displayWith]="short">
        <input matSliderThumb appFine [value]="s.value" (valueChange)="set($event)" [attr.aria-label]="label()">
      </mat-slider>
    }
    @if (pushed(); as p) { <div class="muted">{{ p }}</div> }`,
  styles: `
    :host { display: block; padding: 10px 0 6px; border-top: 1px solid var(--mat-sys-outline-variant); }
    :host:last-child { padding-bottom: 0; }
    mat-slider { margin-top: -8px; margin-bottom: -8px; }
    .label { min-width: 0; }
    .value { margin-right: 4px; font: var(--mat-sys-label-large); }
    .on { color: var(--mat-sys-primary); }
    .bound { max-width: 100%; margin-bottom: 8px; }`,
})
export class Setting {
  private store = inject(Store);
  readonly slot = input.required<string>();
  readonly label = input.required<string>();
  readonly help = input.required<string | string[]>();
  protected readonly t = t;
  protected readonly short = shortValue;

  readonly spec = computed(() => this.store.slider(this.slot()));
  readonly shown = computed(() => String(+Number(this.spec()?.value ?? 0).toFixed(3)));
  readonly bind = computed(() => this.store.item()!.bind[this.slot()]);
  readonly sensorName = computed(() => this.bind()?.sensor.entity.split('.')[1].replace(/_/g, ' ').slice(0, 28) ?? '');
  readonly pushed = computed(() => {
    const p = this.store.pusher(this.slot());
    if (!p) return '';
    const b = this.store.item()!.bind[p];
    return t('jumps to {value} when {entity} jumps', { value: b.push_to, entity: b.sensor.entity });
  });

  open() { this.store.open.set(this.slot()); }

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
