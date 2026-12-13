// The state of the editor: the effect being edited, the garland of the preview and the live preview session.
import { Injectable, computed, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Bind, Entity, Item, Layer, Wizard, api, bytes } from './api';
import { t, tServer } from './i18n';

export interface SliderSpec { value: number; lo: number; hi: number; step: number; reading?: boolean }

export const round3 = (v: number) => +Number(v).toPrecision(3);
export const isJumpSlot = (s: string) => /^jump[1-8]$/.test(s);
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* no storage */ } };
const recall = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

@Injectable({ providedIn: 'root' })
export class Store {
  private snack = inject(MatSnackBar);

  readonly data = signal<Wizard | null>(null);
  readonly item = signal<Item | null>(null);
  readonly orig = signal<string | null>(null);
  readonly dirty = signal(false);
  readonly devices = signal<string[]>([]);
  readonly device = signal('');
  readonly open = signal<string | null>(null);  // the slot whose sensor screen is open
  readonly tab = signal(0);  // the layer shown, -1: the whole effect
  readonly layout = signal<[number, number][]>([]);
  readonly frame = signal<Uint8Array>(new Uint8Array());
  readonly seen = signal<number | null>(null);  // what the effect reads from the open sensor, percent
  readonly jumped = signal(false);
  /** What the preview reads from every bound slot, 0..1. */
  readonly values = signal<Record<string, { value: number; kick: number }>>({});
  /** The sensor value set by hand in the preview, 0..1; null: the sensor itself. */
  readonly hand = signal<number | null>(null);
  /** All entities of Home Assistant by id, in the order of their names. */
  readonly entities = signal<ReadonlyMap<string, Entity>>(new Map());
  readonly tree = computed(() => this.data()?.shapes[this.device()] === 'tree');

  private sid: string | null = null;
  private run = 0;
  private frameTimer?: ReturnType<typeof setTimeout>;
  private updateTimer?: ReturnType<typeof setTimeout>;

  say(msg: string, ms = 4000) { this.snack.open(msg, t('Close'), { duration: ms }); }
  fail(e: unknown) { this.say(tServer((e as Error).message), 8000); }

  async loadEntities() {
    try {
      const list = await api<Entity[]>('ha/entities?limit=0');
      list.sort((a, b) => (a.name || a.entity_id).localeCompare(b.name || b.entity_id));
      this.entities.set(new Map(list.map(e => [e.entity_id, e])));
    } catch (e) { this.fail(e); }
  }

  /** The friendly name; until it is known, the id as words. */
  entityName(id: string): string {
    return this.entities().get(id)?.name || (id.split('.')[1] ?? id).split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  async load() {
    void this.loadEntities();
    try {
      this.data.set(await api<Wizard>('wizard'));
      const status = await api<{ name: string }[]>('status');
      this.devices.set(status.map(d => d.name));
    } catch (e) { this.fail(e); return; }
    const names = this.devices().length ? this.devices() : Object.keys(this.data()!.shapes);
    this.devices.set(names);
    const saved = recall('preview-device');
    this.device.set(saved && names.includes(saved) ? saved : names[0] ?? '');
    const items = this.data()!.items;
    const last = recall('next-effect-name');
    const item = items.find(i => i.name === last) ?? items[0];
    if (item) this.edit(item);
  }

  edit(item: Item) {
    this.item.set(structuredClone(item));
    this.orig.set(item.name);
    this.dirty.set(false);
    this.open.set(null);
    this.tab.set(0);
    remember('next-effect-name', item.name);
    void this.startPreview();
  }

  setDevice(name: string) {
    this.device.set(name);
    remember('preview-device', name);
    void this.startPreview();
  }

  /** Change the effect; the preview takes it shortly after. */
  change(fn: (item: Item) => void, preview = true) {
    const cur = this.item();
    if (!cur) return;
    const next = structuredClone(cur);
    fn(next);
    this.item.set(next);
    this.dirty.set(true);
    if (!preview) return;
    clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(() => void this.updatePreview(), 250);
  }

  // -- preview --------------------------------------------------------------------------------------------
  stopPreview() {
    this.run++;
    clearTimeout(this.frameTimer);
    clearTimeout(this.updateTimer);
    if (this.sid) void api(`live/preview/${this.sid}/stop`, undefined, 'POST').catch(() => {});
    this.sid = null;
    this.values.set({});
    this.hand.set(null);
  }

  private async startPreview() {
    this.stopPreview();
    const run = this.run;
    if (!this.item() || !this.device()) return;
    try {
      const r = await api<{ id: string; layout: [number, number][] }>('wizard/preview/start', { device: this.device(), item: this.item() });
      if (run !== this.run) return;
      this.sid = r.id;
      this.frame.set(new Uint8Array(3 * r.layout.length));
      this.layout.set(r.layout);
      void this.tick(run);
    } catch (e) { if (run === this.run) this.fail(e); }
  }

  private async updatePreview() {
    if (!this.sid) return this.startPreview();
    try { await api(`wizard/preview/${this.sid}/update`, this.item()); } catch (e) {
      if (/expired/.test((e as Error).message)) void this.startPreview(); else this.fail(e);
    }
  }

  private async tick(run: number) {
    if (run !== this.run) return;
    let wait = 1000;
    if (!document.hidden) {
      try {
        const r = await api<{ frame: string; values: Record<string, { value: number; kick: number }> }>(`live/preview/${this.sid}/frame`);
        if (run !== this.run) return;
        this.frame.set(bytes(r.frame));
        this.values.set(r.values);
        const v = r.values[this.open() ?? ''];
        this.seen.set(v ? Math.round(v.value * 100) : null);
        this.jumped.set(!!v && v.kick > 0.05);
        wait = 80;
      } catch (e) {
        if (run !== this.run) return;
        if (/expired/.test((e as Error).message)) void this.startPreview(); else this.fail(e);
        return;
      }
    }
    this.frameTimer = setTimeout(() => void this.tick(run), wait);
  }

  async manual(slot: string, body: { value?: number | null; kick?: boolean }) {
    if (!this.sid) return;
    if (body.value !== undefined) this.hand.set(body.value);
    try { await api(`live/preview/${this.sid}/manual`, { name: slot, ...body }); } catch (e) { this.fail(e); }
  }

  // -- saving and the garland -------------------------------------------------------------------------------
  async save(): Promise<boolean> {
    const item = this.item();
    if (!item) return false;
    try {
      const r = await api<{ item: Item }>('wizard', { item: { ...item, name: item.name.trim() }, orig: this.orig() }, 'PUT');
      this.data.set(await api<Wizard>('wizard'));
      this.item.set(r.item);
      this.orig.set(r.item.name);
      this.dirty.set(false);
      remember('next-effect-name', r.item.name);
    } catch (e) { this.fail(e); return false; }
    this.say(t('Saved.'));
    void this.updatePreview();
    return true;
  }

  async play() {
    if (!await this.save()) return;
    try {
      await api('live/play', { scene: this.orig(), devices: [this.device()], restart: true });
      this.say(t('Saved and playing on {dev}.', { dev: this.device() }));
    } catch (e) { this.fail(e); }
  }

  async stopGarland() {
    try { await api('live/stop', { devices: [this.device()] }); this.say(t('Stopped.')); } catch (e) { this.fail(e); }
  }

  async remove() {
    try {
      await api('wizard/' + encodeURIComponent(this.orig()!), undefined, 'DELETE');
      this.data.set(await api<Wizard>('wizard'));
    } catch (e) { this.fail(e); return; }
    const next = this.data()!.items[0];
    if (next) this.edit(next); else { this.stopPreview(); this.item.set(null); }
  }

  // -- sliders and their sensors ---------------------------------------------------------------------------
  private type(l: Layer) { return this.data()!.types[l.type]; }

  /** The slider behind a slot, null for the slots without one. */
  slider(slot: string, item = this.item()!): SliderSpec | null {
    if (slot === 'brightness') return { value: item.brightness, lo: 0.05, hi: 1, step: 0.05 };
    const [id, key] = slot.split('.');
    const ly = item.layers.find(l => l.id === id);
    if (!ly || !key) return null;
    if (key === 'opacity' || key === 'base') return { value: ly[key], lo: 0, hi: 1, step: 0.05 };
    const r = ly.readings?.find(x => x.id === key);
    if (r) return { value: r.level, lo: 0, hi: 1, step: 0.05, reading: true };
    const p = this.type(ly).params.find(x => x.key === key);
    return p ? { value: ly.params[key], lo: p.min, hi: p.max, step: p.step } : null;
  }

  sliderSlots(item = this.item()!): string[] {
    return ['brightness', ...item.layers.flatMap(l => [...this.type(l).params.map(p => p.key), ...(l.readings ?? []).map(r => r.id), 'opacity', 'base'].map(k => `${l.id}.${k}`))];
  }

  /** The slot whose sensor pushes this slider on a jump. */
  pusher(slot: string, item = this.item()!): string | undefined {
    return Object.keys(item.bind).find(s => s !== slot && item.bind[s].push === slot);
  }

  slotLabel(slot: string): string {
    const item = this.item()!;
    if (slot === 'brightness') return t('Brightness');
    const [id, key] = slot.split('.');
    const n = item.layers.findIndex(l => l.id === id);
    if (n < 0) return slot;
    const ly = item.layers[n], type = this.type(ly);
    const r = ly.readings?.findIndex(x => x.id === key) ?? -1;
    const label = key === 'opacity' ? t('Opacity') : key === 'base' ? t('Base brightness') : r >= 0 ? t('Reading {n}', { n: r + 1 })
      : t(type.params.find(p => p.key === key)!.label);
    const title = t(type.title);
    if (label === title) return t('Layer {n}: {title}', { n: n + 1, title });
    return t('Layer {n} ({title}): {label}', { n: n + 1, title, label });
  }

  bind(slot: string, fn: (b: Bind, item: Item) => void) { this.change(i => { const b = i.bind[slot]; if (b) fn(b, i); }); }
}
