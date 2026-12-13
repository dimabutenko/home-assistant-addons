// The sensor panel of one slider: sensor / scale / reaction / on a jump / test.
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { Bind, Entity, Sensor, SensorInfo, api } from './api';
import { Help } from './help';
import { t, tServer } from './i18n';
import { Store, round3 } from './store';

const ACTIONS: [string, string][] = [['', 'nothing of its own'], ['ring', 'ring at a random place'], ['flash', 'flash'],
  ['burst', 'burst of blinks'], ['comet', 'shooting star'], ['brighten', 'brighten'], ['push', 'push a slider']];

@Component({
  selector: 'app-sensor',
  imports: [MatAutocompleteModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatDividerModule,
    MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatSliderModule, Help],
  templateUrl: './sensor.html',
  styles: `
    :host { display: block; padding: 0 16px 16px; border: 1px solid var(--mat-sys-outline-variant); border-radius: var(--mat-sys-corner-medium); margin: 8px 0 16px; }
    @media (max-width: 599px) { :host { padding: 0 8px 8px; } }
    mat-button-toggle-group { max-width: 100%; }
    mat-form-field + svg { margin-top: 12px; }
    table { border-collapse: collapse; width: 100%; table-layout: fixed; }
    .arrow { width: 32px; }
    th { text-align: left; font: var(--mat-sys-label-medium); padding-right: 8px; }
    td { padding: 4px 8px 4px 0; vertical-align: middle; }
    td mat-form-field { width: 100%; }
    svg { display: block; width: 100%; height: 110px; border-bottom: 1px solid var(--mat-sys-outline-variant); }
    polyline { fill: none; stroke: var(--mat-sys-primary); stroke-width: 2; vector-effect: non-scaling-stroke; }
    line { stroke: var(--mat-sys-tertiary); stroke-width: 1; vector-effect: non-scaling-stroke; }
    input[type=color] { width: 48px; height: 32px; }`,
})
export class SensorPanel {
  protected store = inject(Store);
  readonly slot = input.required<string>();
  protected readonly t = t;
  protected readonly tServer = tServer;
  protected readonly round = round3;

  readonly bind = computed<Bind | undefined>(() => this.store.item()!.bind[this.slot()]);
  readonly spec = computed(() => this.store.slider(this.slot()));
  readonly info = signal<SensorInfo | null>(null);
  readonly results = signal<Entity[]>([]);
  readonly entity = signal<Entity | null>(null);
  private searchTimer?: ReturnType<typeof setTimeout>;
  private asked = '';

  readonly actions = computed(() => ACTIONS.map(([v, label]) => [v, t(label)]));
  readonly attributes = computed(() => [...new Set([...(this.entity()?.attributes ?? []), this.bind()?.sensor.attribute ?? ''].filter(Boolean))]);
  readonly sense = computed(() => Math.round(1 + (0.5 - (this.bind()?.sensor.kick ?? 0.25)) / 0.48 * 9));
  readonly pushTargets = computed(() => {
    const item = this.store.item()!, slot = this.slot();
    return this.store.sliderSlots(item)
      .filter(s => s === slot || (!item.bind[s] && (!this.store.pusher(s) || this.store.pusher(s) === slot)))
      .map(s => [s, this.store.slotLabel(s)]);
  });
  readonly pushSpec = computed(() => { const p = this.bind()?.push; return p ? this.store.slider(p) : null; });
  readonly points = computed(() => {
    const i = this.info();
    if (!i?.points.length) return '';
    // a flat history is drawn in the middle
    const lo = i.hi > i.lo ? i.lo : i.lo - 0.5, hi = i.hi > i.lo ? i.hi : i.lo + 0.5;
    return i.points.map((v, k) => `${k / Math.max(1, i.points.length - 1) * 600},${100 - (v - lo) / (hi - lo) * 90}`).join(' ');
  });
  readonly rows = [
    { key: 'min', end: 'from', text: 'lowest of the last 30 minutes', plain: 'low' },
    { key: 'max', end: 'to', text: 'highest', plain: 'high' },
  ] as const;

  constructor() {
    // the history of the sensor: again when the entity, the attribute or a setting of the sensor changes
    effect(() => {
      const s = this.bind()?.sensor;
      const key = JSON.stringify(s ?? null);
      if (key === this.asked) return;
      this.asked = key;
      untracked(() => void this.readInfo(s, key));
    });
  }

  private async readInfo(s: Sensor | undefined, key: string) {
    if (!s) { this.info.set(null); return; }
    try {
      const info = await api<SensorInfo>('wizard/sensor', { sensor: s });
      if (key !== this.asked) return;
      this.info.set(info);
      if (this.entity()?.entity_id !== s.entity) {
        const list = await api<Entity[]>('ha/entities?q=' + encodeURIComponent(s.entity));
        this.entity.set(list.find(e => e.entity_id === s.entity) ?? null);
      }
    } catch (e) { this.store.fail(e); }
  }

  search(q: string) {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(async () => {
      try { this.results.set(q ? await api<Entity[]>('ha/entities?q=' + encodeURIComponent(q)) : []); } catch (e) { this.store.fail(e); }
    }, 300);
  }

  /** Bind the slider to an entity; the scale starts as the range of the last half hour. */
  async pick(entity: Entity, attribute = '') {
    const slot = this.slot(), old = this.bind(), spec = this.spec()!;
    const s: Sensor = { smooth: 2, kick: 0.25, auto: false, ...old?.sensor, entity: entity.entity_id, attribute, min: 0, max: 1 };
    try {
      const info = await api<SensorInfo>('wizard/sensor', { sensor: s });
      const lo = info.lo ?? info.value, hi = info.hi ?? info.value;
      const binary = /^(binary_sensor|switch|input_boolean|light|person|media_player)\./.test(s.entity) && !attribute;
      if (!binary && lo !== null && lo !== undefined) {
        s.min = round3(lo);
        s.max = round3(hi! > lo ? hi! : lo + Math.max(1, Math.abs(lo) * 0.1));
      }
      if (s.max === s.min) s.max = s.min + 1;
    } catch (e) { this.store.fail(e); }
    this.entity.set(entity);
    this.results.set([]);
    const pusher = this.store.pusher(slot);
    if (pusher) {  // one sensor on a slider: its own one replaces the push of another
      this.store.say(t('"{slider}" is not pushed by {entity} any more: a slider takes one sensor.',
        { slider: this.store.slotLabel(slot), entity: this.store.item()!.bind[pusher].sensor.entity }), 6000);
    }
    this.store.change(item => {
      if (pusher) item.bind[pusher].push = '';
      const bind: Bind = { sensor: s };
      if (old) for (const k of ['jump', 'color', 'push', 'push_to'] as const) if (old[k] !== undefined) (bind as any)[k] = old[k];
      bind.from = old ? old.from : spec.reading ? 0 : spec.value;
      bind.to = old ? old.to : spec.reading ? 1 : +(Math.round((spec.value + (spec.hi - spec.value) * 0.6) / spec.step) * spec.step).toFixed(3);
      item.bind[slot] = bind;
    });
  }

  remove() {
    this.store.change(item => { delete item.bind[this.slot()]; });
    this.store.open.set(null);
  }

  setSensor<K extends keyof Sensor>(key: K, value: Sensor[K]) {
    this.store.bind(this.slot(), b => { b.sensor[key] = value; if (b.sensor.max === b.sensor.min) b.sensor.max = b.sensor.min + 1; });
  }

  private number(text: string): number | null { return text !== '' && !Number.isNaN(Number(text)) ? Number(text) : null; }

  setScale(key: 'min' | 'max', text: string) {
    const v = this.number(text);
    if (v !== null) this.setSensor(key, v);
  }

  setEnd(end: 'from' | 'to', text: string) {
    const v = this.number(text), s = this.spec()!;
    if (v !== null) this.store.bind(this.slot(), b => { b[end] = Math.min(s.hi, Math.max(s.lo, v)); });
  }

  setSense(v: number) { this.setSensor('kick', round3(0.5 - (v - 1) / 9 * 0.48)); }

  setBind(key: 'jump' | 'color', v: string) { this.store.bind(this.slot(), b => { if (v) b[key] = v; else delete b[key]; }); }

  pushTo(target: string) {
    const s = target ? this.store.slider(target) : null;
    this.store.bind(this.slot(), b => {
      b.push = target;
      if (s) b.push_to = round3(s.value + (s.hi - s.value > s.value - s.lo ? s.hi - s.value : s.lo - s.value) * 0.6);
      else delete b.push_to;
    });
  }

  setPushValue(text: string) {
    const v = this.number(text), s = this.pushSpec()!;
    if (v !== null) this.store.bind(this.slot(), b => { b.push_to = Math.min(s.hi, Math.max(s.lo, v)); });
  }
}
