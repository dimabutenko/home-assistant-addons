// One setting as one block: its name, "?", the sensor button, and the slider or what the sensor does with it.
import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSliderModule } from '@angular/material/slider';
import { ACTIONS } from './api';
import { Fine, shortValue } from './fine';
import { Help } from './help';
import { low, t } from './i18n';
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
      <button matButton="tonal" type="button" class="bound" (click)="open()">
        <span class="lines">
          <span class="name">{{ sensorName() }}</span>
          <span>@if (current() !== null) { {{ t('now {value}', { value: current() }) }} · {{ low(range()) }} } @else { {{ range() }} }</span>
          @if (jump(); as j) { <span>{{ j }}</span> }
        </span>
      </button>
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
    .bound { width: 100%; height: auto; min-height: 40px; margin-bottom: 8px; padding-block: 8px;
      border-radius: var(--mat-sys-corner-large); justify-content: flex-start; text-align: left; }
    .lines { display: flex; flex-direction: column; overflow-wrap: anywhere; }
    .lines span { font: var(--mat-sys-body-medium); }
    .lines .name { font: var(--mat-sys-title-small); }`,
})
export class Setting {
  private store = inject(Store);
  readonly slot = input.required<string>();
  readonly label = input.required<string>();
  readonly help = input.required<string | string[]>();
  protected readonly t = t;
  protected readonly low = low;
  protected readonly short = shortValue;

  readonly spec = computed(() => this.store.slider(this.slot()));
  readonly shown = computed(() => String(+Number(this.spec()?.value ?? 0).toFixed(3)));
  readonly bind = computed(() => this.store.item()!.bind[this.slot()]);
  readonly sensorName = computed(() => {
    const s = this.bind()?.sensor;
    if (!s) return '';
    return this.store.entityName(s.entity) + (s.attribute ? ' · ' + s.attribute : '');
  });
  /** The value of the setting that the sensor gives at this moment (as app/layered.py counts it). */
  readonly current = computed(() => {
    const b = this.bind(), v = this.store.values()[this.slot()];
    return b?.from === undefined || !v ? null : +(b.from + (b.to! - b.from) * v.value).toFixed(2);
  });
  readonly range = computed(() => t('from {from} to {to}', { from: this.bind()?.from, to: this.bind()?.to }));
  readonly jump = computed(() => {
    const b = this.bind();
    if (!b?.jump) return '';
    if (b.jump !== 'push') return t('on a jump: {action}', { action: low(t(ACTIONS.find(a => a[0] === b.jump)?.[1] ?? b.jump)) });
    return b.push ? t('on a jump: "{slider}" goes to {value}', { slider: this.store.slotLabel(b.push), value: b.push_to }) : '';
  });
  readonly pushed = computed(() => {
    const p = this.store.pusher(this.slot());
    if (!p) return '';
    const b = this.store.item()!.bind[p];
    return t('jumps to {value} when {entity} jumps', { value: b.push_to, entity: this.store.entityName(b.sensor.entity) });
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
