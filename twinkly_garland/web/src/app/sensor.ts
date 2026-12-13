// The sensor of one slider, a card for each group: sensor / scale / reaction / on a jump / test.
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatAutocomplete, MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { RouterLink } from '@angular/router';
import { ACTIONS, Bind, Entity, Sensor, SensorInfo, api } from './api';
import { Fine, shortValue } from './fine';
import { Help } from './help';
import { low, t, n, tServer } from './i18n';
import { Store, isJumpSlot, round3 } from './store';

const PAGE = 100;  // options drawn at once, more on scroll: a home has well over a thousand entities

@Component({
  selector: 'app-sensor',
  imports: [MatAutocompleteModule, MatButtonModule, MatButtonToggleModule, MatCardModule, MatCheckboxModule,
    MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatSliderModule, RouterLink, Fine, Help],
  templateUrl: './sensor.html',
  styles: `
    :host { display: block; }
    mat-form-field + .row { margin-top: 8px; }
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
    input[type=color] { width: 48px; height: 32px; }
    .entity { display: block; overflow-wrap: anywhere; line-height: 1.4; }
    mat-option { padding-block: 4px; }`,
})
export class SensorPanel {
  protected store = inject(Store);
  readonly slot = input.required<string>();
  /** Nothing is picked on the page "Sensors": the field has nothing to offer. */
  protected readonly none = computed(() => this.store.picked()?.size === 0);
  protected readonly t = t;
  protected readonly low = low;
  protected readonly short = shortValue;
  protected readonly tServer = tServer;
  protected readonly round = round3;

  readonly bind = computed<Bind | undefined>(() => this.store.item()!.bind[this.slot()]);
  readonly spec = computed(() => this.store.slider(this.slot()));
  readonly info = signal<SensorInfo | null>(null);
  readonly query = signal('');
  private readonly limit = signal(PAGE);
  readonly results = computed(() => {
    const q = this.query().trim().toLowerCase(), out: Entity[] = [], max = this.limit(), picked = this.store.picked();
    for (const e of this.store.entities().values()) {
      if (out.length >= max) break;
      if (!picked?.has(e.entity_id)) continue;
      if (!q || e.entity_id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)) out.push(e);
    }
    return out;
  });
  readonly entity = computed(() => this.store.entities().get(this.bind()?.sensor.entity ?? '') ?? null);
  private asked = '';

  /** The sensor of "When a sensor jumps": its action is chosen there. */
  readonly isEvent = computed(() => this.slot() === 'event');
  /** A sensor only for a jump: no value to try by hand, and it always does something. */
  readonly isJump = computed(() => isJumpSlot(this.slot()));
  readonly actions = computed(() => ACTIONS.filter(a => a[0] || !this.isJump()).map(([v, label]) => [v, t(label)]));
  /** The jump is drawn in a colour that can be chosen. */
  readonly coloured = computed(() => {
    const does = this.isEvent() ? this.store.item()!.event : this.bind()?.jump ?? '';
    return ['ring', 'burst', 'comet', ...(this.isEvent() ? [] : ['flash'])].includes(does);
  });
  readonly attributes = computed(() => [...new Set([...(this.entity()?.attributes ?? []), this.bind()?.sensor.attribute ?? ''].filter(Boolean))]);
  readonly sense = computed(() => Math.round(1 + (0.5 - (this.bind()?.sensor.kick ?? 0.25)) / 0.48 * 9));
  /** Where the test slider stands: set by hand, else what the preview reads from the sensor. */
  readonly testValue = computed(() => this.store.hand() ?? this.store.values()[this.slot()]?.value ?? 0.5);
  /** The value set by hand in the units of the sensor. */
  readonly byHand = computed(() => {
    const v = this.store.hand(), s = this.bind()?.sensor, i = this.info();
    if (v === null || !s) return '';
    const [lo, hi] = s.auto && i ? [i.lo, i.hi] : [s.min, s.max];
    return t('by hand, instead of the sensor: {value} {unit}', { value: round3(lo + (hi - lo) * v), unit: i?.unit ?? '' });
  });
  /** A jump does something only with an action picked. */
  readonly jumpDoes = computed(() => {
    if (this.isEvent()) return this.store.item()!.event !== 'none';
    const b = this.bind();
    return !!b?.jump && (b.jump !== 'push' || !!b.push);
  });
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
    { key: 'min', end: 'from', text: n('lowest of the last 30 minutes'), plain: n('low') },
    { key: 'max', end: 'to', text: n('highest'), plain: n('high') },
  ] as const;

  constructor() {
    // the value set by hand does not outlive the panel it was set in
    inject(DestroyRef).onDestroy(() => {
      if (this.store.hand() !== null) void this.store.manual(this.slot(), { value: null });
    });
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
    } catch (e) { this.store.fail(e); }
  }

  search(q: string) {
    this.query.set(q);
    this.limit.set(PAGE);
  }

  /** The list opens with everything in it; the next part is drawn when the scroll nears the end. */
  opened(auto: MatAutocomplete) {
    setTimeout(() => {
      const panel: HTMLElement | undefined = auto.panel?.nativeElement;
      if (panel) panel.onscroll = () => {
        if (panel.scrollTop + panel.clientHeight > panel.scrollHeight - 200 && this.results().length === this.limit()) {
          this.limit.update(n => n + PAGE);
        }
      };
    });
  }

  /** Bind the slider to an entity; the scale starts as the range of the last half hour. */
  async pick(entity: Entity, attribute = '') {
    const slot = this.slot(), old = this.bind(), spec = this.spec();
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
    this.search('');
    const pusher = this.store.pusher(slot);
    if (pusher) {  // one sensor on a slider: its own one replaces the push of another
      this.store.say(t('"{slider}" is not pushed by {entity} any more: a slider takes one sensor.',
        { slider: this.store.slotLabel(slot), entity: this.store.item()!.bind[pusher].sensor.entity }), 6000);
    }
    this.store.change(item => {
      if (pusher) item.bind[pusher].push = '';
      const bind: Bind = { sensor: s };
      if (old) for (const k of ['jump', 'color', 'push', 'push_to'] as const) if (old[k] !== undefined) (bind as any)[k] = old[k];
      if (isJumpSlot(slot) && !bind.jump) bind.jump = 'ring';
      if (spec) {  // colours and jumps have no slider behind them
        bind.from = old ? old.from : spec.value;
        bind.to = old ? old.to : +(Math.round((spec.value + (spec.hi - spec.value) * 0.6) / spec.step) * spec.step).toFixed(3);
      }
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
