// The state of the editor: the effect being edited, the garland of the preview and the live preview session.
import { Injectable, computed, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Bind, Entity, Item, Layer, Status, Wizard, api, bytes, stream } from './api';
import { t, tServer } from './i18n';
import { TryOn } from './tryon';

export interface SliderSpec { value: number; lo: number; hi: number; step: number }

export const round3 = (v: number) => +Number(v).toPrecision(3);
export const isJumpSlot = (s: string) => /^jump[1-8]$/.test(s);
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* no storage */ } };
const recall = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

/** The same text for the same values, whatever the order of the keys. */
const text = (v: unknown) => JSON.stringify(v, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);

@Injectable({ providedIn: 'root' })
export class Store {
  private snack = inject(MatSnackBar);
  readonly tryOn = inject(TryOn);

  readonly data = signal<Wizard | null>(null);
  readonly item = signal<Item | null>(null);
  readonly orig = signal<string | null>(null);
  private readonly saved = signal<string | null>(null);  // the item as it is in the add-on; none for a new one
  /** The effect differs from the saved one: a value put back counts as no change. */
  readonly dirty = computed(() => this.item() !== null && text(this.item()) !== this.saved());
  /** A new effect as it was made: nothing of the user's is lost when it is dropped. */
  private readonly made = signal<string | null>(null);
  readonly untouched = computed(() => this.item() !== null && text(this.item()) === this.made());
  /** The effect of the add-on the editor holds a copy of. */
  readonly copyOf = signal<string | null>(null);
  readonly devices = signal<string[]>([]);
  /** What every garland does now. */
  readonly status = signal<Status[]>([]);
  readonly device = signal('');
  readonly open = signal<string | null>(null);  // the slot whose sensor screen is open
  readonly tab = signal(0);  // the layer shown, -1: the whole effect
  /** The ids of the layers whose list of patterns is open. */
  readonly picking = signal<ReadonlySet<string>>(new Set());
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

  private watching = false;  // the editor is open: only then a preview runs
  private sid: string | null = null;
  private run = 0;
  private frameTimer?: ReturnType<typeof setTimeout>;
  private frames?: AbortController;
  private updateTimer?: ReturnType<typeof setTimeout>;

  say(msg: string, ms = 4000) { this.snack.open(msg, t('Close'), { duration: ms }); }
  fail(e: unknown) { this.say(tServer((e as Error).message), 8000); }

  /** The entities picked on the page "Sensors": the only ones the editor offers; null until they are known. */
  readonly picked = signal<ReadonlySet<string> | null>(null);
  private pickedQueue = Promise.resolve();

  async loadPicked() {
    try { this.picked.set(new Set(await api<string[]>('sensors/picked'))); } catch (e) { this.fail(e); }
  }

  /** One change after another: the answers come back in the order of the clicks. */
  changePicked(add: string[], remove: string[] = []) {
    return this.pickedQueue = this.pickedQueue.then(async () => {
      try { this.picked.set(new Set(await api<string[]>('sensors/picked', { add, remove }))); } catch (e) { this.fail(e); }
    });
  }

  async loadEntities() {
    void this.loadPicked();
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

  private loading?: Promise<void>;
  /** The first load, once: the shell and the editor's route both wait for it. */
  start() { return this.loading ??= this.load(); }

  async load() {
    try { this.data.set(await api<Wizard>('wizard')); } catch (e) { this.fail(e); return; }
    // the garlands are known from here: the status asks them all, an offline one takes seconds, no picture waits for it
    const names = Object.keys(this.data()!.shapes);
    this.devices.set(names);
    const saved = recall('preview-device');
    this.device.set(saved && names.includes(saved) ? saved : names[0] ?? '');
  }

  async refresh() {
    try { this.data.set(await api<Wizard>('wizard')); } catch (e) { this.fail(e); }
  }

  async loadStatus(fresh = true) {
    try { this.status.set(await api<Status[]>('status' + (fresh ? '?fresh=true' : ''))); } catch (e) {
      this.say(t('Status failed: {error}', { error: tServer((e as Error).message) }), 8000);
    }
  }

  /** The starting points of the add-on, named in the language of the page. */
  readonly templates = computed(() => (this.data()?.templates ?? []).map(i => ({ ...i, name: t(i.name) })));

  /** The effects in the saved order, by name, or by the pattern of the base layer and then by name. */
  sorted(sort: string, items = this.data()!.items): Item[] {
    if (sort === 'saved') return items;
    const name = (a: Item, b: Item) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    const base = (i: Item) => t(this.data()!.types[i.layers[0].type].title);
    return [...items].sort(sort === 'pattern' ? (a, b) => base(a).localeCompare(base(b)) || name(a, b) : name);
  }

  /** The effect of the editor after a reload of the page: the last one. */
  openLast() {
    const items = this.data()?.items ?? [], last = recall('next-effect-name');
    const item = items.find(i => i.name === last) ?? items[0];
    if (item && !this.item()) this.openItem(item);
  }

  /** A saved effect in the editor; one of the add-on cannot be changed, so a copy of it. */
  openItem(item: Item) {
    if (item.origin !== 'addon') { this.edit(item); return; }
    this.create(item);
    this.copyOf.set(item.name);
    remember('next-effect-name', item.name);
    this.say(t('This effect belongs to the add-on, so you are editing a copy of it.'), 6000);
  }

  edit(item: Item) {
    this.item.set(structuredClone(item));
    this.orig.set(item.name);
    this.saved.set(text(item));
    this.made.set(null);
    this.copyOf.set(null);
    this.open.set(null);
    this.tab.set(0);
    this.picking.set(new Set());
    remember('next-effect-name', item.name);
    void this.startPreview();
  }

  /** A new effect, not saved yet: one layer of stripes (null), from a template or a copy of an effect. */
  create(source: Item | null) {
    this.edit(source ?? this.template('stripes'));
    this.item.update(i => ({ ...i!, name: this.freeName(!source ? 'My effect' : source.origin === 'template' ? source.name : `${source.name.slice(0, 24)} copy`) }));
    this.orig.set(null);
    this.saved.set(null);
    this.made.set(text(this.item()));
    // only a layer whose pattern nobody has picked opens with the list; a copied effect has its patterns
    if (!source) this.picking.set(new Set(['l1']));
  }

  /** An effect of one layer of this pattern, as a new one starts. */
  template(kind: string): Item {
    return { name: '', shape: 'any', brightness: 0.9, event: 'none',
      colors: { mode: 'fixed', palettes: [this.data()!.types[kind].palette], at: [] }, layers: [this.newLayer(kind, 'l1')], bind: {} };
  }

  private newLayer(kind: string, id: string): Layer {
    const type = this.data()!.types[kind];
    const params: Record<string, any> = Object.fromEntries(type.params.map(p => [p.key, p.default]));
    for (const [k, c] of Object.entries(type.choices)) params[k] = c.default;
    return { id, type: kind, mapping: 'plane', params, palette: null, blend: type.blend || 'screen', opacity: 1, base: 0,
      mask: { type: 'none', from: 0, to: 1, invert: false } };
  }

  private freeName(base: string): string {
    const taken = new Set(this.data()!.items.map(i => i.name));
    let name = base, k = 2;
    while (taken.has(name)) name = `${base.slice(0, 29)} ${k++}`;
    return name;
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
    if (!preview) return;
    clearTimeout(this.updateTimer);
    this.updateTimer = setTimeout(() => void this.updatePreview(), 250);
  }

  // -- layers and colours ----------------------------------------------------------------------------------
  pickPattern(id: string, on: boolean) {
    this.picking.update(s => { const next = new Set(s); if (on) next.add(id); else next.delete(id); return next; });
  }

  /** Another pattern for a layer: it keeps its place, mixing and colours; its sensors go. */
  setPattern(id: string, kind: string) {
    this.pickPattern(id, false);
    if (this.item()!.layers.find(l => l.id === id)!.type === kind) return;
    this.closeSlots(id + '.');
    this.change(item => {
      const at = item.layers.findIndex(l => l.id === id), ly = item.layers[at];
      item.layers[at] = { ...this.newLayer(kind, id), blend: this.data()!.types[kind].blend || ly.blend, mapping: ly.mapping,
        opacity: ly.opacity, base: ly.base, mask: ly.mask, palette: ly.palette };
      this.dropBinds(item, id);
    });
  }

  addLayer() {
    const layers = this.item()!.layers;
    let k = 1;
    while (layers.some(l => l.id === 'l' + k)) k++;
    this.change(item => { item.layers.push(this.newLayer('twinkle', 'l' + k)); });
    this.pickPattern('l' + k, true);
    this.tab.set(layers.length);
  }

  removeLayer(id: string) {
    this.closeSlots(id + '.');
    this.pickPattern(id, false);
    this.change(item => {
      item.layers = item.layers.filter(l => l.id !== id);
      this.dropBinds(item, id);
    });
    this.tab.update(at => Math.min(at, this.item()!.layers.length - 1));
  }

  /** The layer changes places with the one below it. */
  lowerLayer(at: number) {
    this.change(item => { [item.layers[at - 1], item.layers[at]] = [item.layers[at], item.layers[at - 1]]; });
    this.tab.set(at - 1);
  }

  private dropBinds(item: Item, id: string) {
    for (const slot of Object.keys(item.bind)) if (slot.startsWith(id + '.')) delete item.bind[slot];
    this.cleanPushes(item);
  }

  /** After sliders are gone: a push that pointed at one has nothing to push. */
  private cleanPushes(item: Item) {
    const slots = this.sliderSlots(item);
    for (const b of Object.values(item.bind)) if (b.push && !slots.includes(b.push)) b.push = '';
  }

  private closeSlots(prefix: string) {
    if (this.open()?.startsWith(prefix)) this.open.set(null);
  }

  /** One set of colours, two blended by a sensor, or steps of it; `edit` changes the palettes first. */
  setColorMode(mode: string, edit?: (palettes: Item['colors']['palettes']) => void) {
    if (mode === 'fixed' && this.open() === 'colors') this.open.set(null);
    this.change(item => {
      const col = item.colors;
      edit?.(col.palettes);
      const extra = ['ocean', 'sunset', 'forest', 'lava'].find(p => !col.palettes.includes(p))!;
      col.mode = mode;
      if (mode !== 'fixed' && col.palettes.length < 2) col.palettes.push(extra);
      if (mode === 'fixed') { col.palettes.length = 1; delete item.bind['colors']; }
      if (mode === 'blend') col.palettes.length = 2;
      col.at = mode === 'steps' ? col.palettes.slice(1).map((_, i) => round3((i + 1) / col.palettes.length)) : [];
    });
  }

  /** The add-on renames it in the saved effects; the one in the editor follows, changed or not. */
  renamePalette(old: string, name: string) {
    const to = <T>(p: T) => p === old ? name as T : p;
    const fix = (i: Item): Item => ({ ...i, colors: { ...i.colors, palettes: i.colors.palettes.map(to) },
      layers: i.layers.map(l => ({ ...l, palette: to(l.palette) })) });
    const item = this.item(), saved = this.saved(), made = this.made();
    if (made) this.made.set(text(fix(JSON.parse(made))));
    if (item) this.item.set(fix(item));
    if (saved) this.saved.set(text(fix(JSON.parse(saved))));
  }

  // -- preview --------------------------------------------------------------------------------------------
  showPreview() {
    this.watching = true;
    if (!this.entities().size) void this.loadEntities();  // only the editor names entities
    void this.startPreview();
  }

  hidePreview() {
    this.watching = false;
    this.stopPreview();
  }

  stopPreview() {
    this.run++;
    clearTimeout(this.frameTimer);
    this.frames?.abort();
    clearTimeout(this.updateTimer);
    if (this.sid) void api(`live/preview/${this.sid}/stop`, undefined, 'POST').catch(() => {});
    this.sid = null;
    this.values.set({});
    this.hand.set(null);
    this.tryOn.resetHand();
  }

  private async startPreview() {
    this.stopPreview();
    const run = this.run;
    if (!this.watching || !this.item() || !this.device()) return;
    try {
      const r = await api<{ id: string; layout: [number, number][] }>('wizard/preview/start', { device: this.device(), item: this.item() });
      if (run !== this.run) return;
      this.sid = r.id;
      this.frame.set(new Uint8Array(3 * r.layout.length));
      this.layout.set(r.layout);
      void this.watch(run);
    } catch (e) { if (run === this.run) this.fail(e); }
  }

  private async updatePreview() {
    if (!this.sid) return this.startPreview();
    try { await api(`wizard/preview/${this.sid}/update`, this.item()); } catch (e) {
      if (/expired/.test((e as Error).message)) void this.startPreview(); else this.fail(e);
    }
  }

  /** Shows the frames the add-on sends while the page is seen; a lost connection is opened again. */
  private async watch(run: number) {
    if (run !== this.run) return;
    if (!document.hidden) {
      type Line = { frame: string; values: Record<string, { value: number; kick: number }>; error?: string };
      try {
        for await (const lines of stream<Line>(`live/preview/${this.sid}/stream`, this.frames = new AbortController())) {
          if (run !== this.run || document.hidden) break;
          const r = lines[lines.length - 1];  // after a hiccup of the network only the newest is worth drawing
          if (r.error !== undefined) throw new Error(r.error);
          this.frame.set(bytes(r.frame));
          this.values.set(r.values);
          const v = r.values[this.open() ?? ''];
          this.seen.set(v ? Math.round(v.value * 100) : null);
          this.jumped.set(!!v && v.kick > 0.05);
        }
      } catch (e) {
        if (run !== this.run) return;
        const lost = e instanceof TypeError || (e as Error).name === 'AbortError';  // the network, or silence
        if (!lost) {
          if (/expired/.test((e as Error).message)) void this.startPreview(); else this.fail(e);
          return;
        }
      }
      if (run !== this.run) return;
    }
    this.frameTimer = setTimeout(() => void this.watch(run), 1000);
  }

  async manual(slot: string, body: { value?: number | null; kick?: boolean }) {
    this.tryOn.manual(slot, body);  // the garlands of a try-on get it as the preview does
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
      this.saved.set(text(r.item));
      this.copyOf.set(null);
      remember('next-effect-name', r.item.name);
    } catch (e) { this.fail(e); return false; }
    this.say(t('Saved.'));
    void this.updatePreview();
    return true;
  }

  async remove(name: string): Promise<boolean> {
    try { await api('wizard/' + encodeURIComponent(name), undefined, 'DELETE'); } catch (e) { this.fail(e); return false; }
    if (this.orig() === name) {
      this.item.set(null);
      this.orig.set(null);
    }
    await this.refresh();
    return true;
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
    const p = this.type(ly).params.find(x => x.key === key);
    return p ? { value: ly.params[key], lo: p.min, hi: p.max, step: p.step } : null;
  }

  sliderSlots(item = this.item()!): string[] {
    return ['brightness', ...item.layers.flatMap(l => [...this.type(l).params.map(p => p.key), 'opacity', 'base'].map(k => `${l.id}.${k}`))];
  }

  /** The slot whose sensor pushes this slider on a jump. */
  pusher(slot: string, item = this.item()!): string | undefined {
    return Object.keys(item.bind).find(s => s !== slot && item.bind[s].push === slot);
  }

  slotLabel(slot: string): string {
    const item = this.item()!;
    if (slot === 'brightness') return t('Brightness');
    if (slot === 'colors') return t('Colours');
    if (slot === 'event') return t('Jumps');
    if (isJumpSlot(slot)) return t('Jump sensor {n}', { n: slot.slice(4) });
    const [id, key] = slot.split('.');
    const n = item.layers.findIndex(l => l.id === id);
    if (n < 0) return slot;
    const ly = item.layers[n], type = this.type(ly);
    const label = key === 'opacity' ? t('Opacity') : key === 'base' ? t('Base brightness') : t(type.params.find(p => p.key === key)!.label);
    const title = t(type.title);
    if (label === title) return t('Layer {n}: {title}', { n: n + 1, title });
    return t('Layer {n} ({title}): {label}', { n: n + 1, title, label });
  }

  bind(slot: string, fn: (b: Bind, item: Item) => void) { this.change(i => { const b = i.bind[slot]; if (b) fn(b, i); }); }
}
