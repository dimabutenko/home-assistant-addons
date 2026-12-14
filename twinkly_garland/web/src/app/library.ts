// The Library: every saved effect with a moving thumbnail; make, play, edit, delete.
import { Component, DestroyRef, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatRippleModule } from '@angular/material/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { ClipKeys, Clips, Item, api, unpackClip } from './api';
import { keepClips, recallClips } from './clipstore';
import { confirm } from './confirm';
import { Help } from './help';
import { low, n, t } from './i18n';
import { Leds } from './leds';
import { scrolled } from './nav';
import { Store } from './store';

const SORTS: [string, string][] = [['saved', n('as saved')], ['name', n('by name')], ['pattern', n('by base pattern')]];

// id: the key of the add-on; null: not to be kept, asked again next time
interface Clip { layout: [number, number][]; fps: number; frames: Uint8Array[]; id: string | null }
// kept while the page is open: coming back from the editor draws at once; clipstore.ts keeps them for the next visit
const clips = new Map<string, Clip>();
const key = (device: string, i: Item) => JSON.stringify([device, i.layers, i.colors, i.brightness, i.bind]);
const stored = () => { try { return localStorage.getItem('library-sort'); } catch { return null; } };

const discard = async (store: Store, dialog: MatDialog) =>
  !store.dirty() || store.untouched() || await confirm(dialog, t('Drop the unsaved changes of "{name}"?', { name: store.item()!.name }), t('Discard'));

/** To the editor; the effect with unsaved changes is opened as it was left. */
export async function openEffect(store: Store, dialog: MatDialog, router: Router, item: Item) {
  // the same effect, or the unsaved copy of it, is still in the editor
  if (!(store.dirty() && (store.orig() === item.name || store.copyOf() === item.name))) {
    if (!await discard(store, dialog)) return;
    store.openItem(item);
  }
  await router.navigate(['/library/edit']);
}

@Component({
  selector: 'app-library',
  imports: [Help, Leds, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule,
    MatRippleModule, MatTooltipModule],
  templateUrl: './library.html',
  styleUrl: './library.scss',
  host: { '(document:click)': 'fold($event)', '(document:keydown.escape)': 'dial.set(false)' },
})
export class Library {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  /** The same list as the page "Templates" (the route says which). */
  protected readonly templates: boolean = !!inject(ActivatedRoute).snapshot.data['templates'];
  protected readonly t = t;
  protected readonly sorts = SORTS;
  protected readonly filter = signal('');
  protected readonly sort = signal(SORTS.find(s => s[0] === stored())?.[0] ?? 'saved');
  protected readonly sortName = computed(() => SORTS.find(s => s[0] === this.sort())![1]);
  private readonly loaded = signal(0);  // thumbnails arrived
  private run = 0;
  /** The small button "From a template" is unfolded. */
  protected readonly dial = signal(false);

  /** The groups of the page that have something to show. */
  protected readonly groups = computed(() => {
    this.loaded();
    const device = this.store.device(), q = this.filter().toLowerCase(), items = this.store.data()!.items;
    const cards = (list: Item[]) => this.store.sorted(this.sort(), list).filter(i => i.name.toLowerCase().includes(q)).map(item => ({
      item,
      template: item.origin === 'template',
      whose: item.origin === 'addon' ? { icon: 'extension', label: t('Effect of the add-on') } : { icon: 'person', label: t('My effect') },
      edit: item.origin === 'addon' ? t('Edit a copy') : t('Edit'),
      clip: clips.get(key(device, item)),
      about: [item.layers.map(l => t(this.store.data()!.types[l.type].title)).join(' + '),
        item.shape === 'tree' ? low(t('for a tree')) : item.shape === 'wall' ? low(t('for a wall')) : ''].filter(Boolean).join(' · '),
      on: item.origin === 'template' ? '' : this.store.status().filter(d => d.live && d.live.scene === item.name).map(d => d.name).join(', '),
    }));
    const groups = this.templates ? [{ title: '', cards: cards(this.store.templates()) }] : [
      { title: n('My effects'), cards: cards(items.filter(i => i.origin !== 'addon')) },
      { title: n('Effects of the add-on'), cards: cards(items.filter(i => i.origin === 'addon')) },
    ];
    return groups.filter(g => g.cards.length);
  });

  constructor() {
    void this.store.refresh();
    void this.store.loadStatus();
    const timer = setInterval(() => { if (!document.hidden) void this.store.loadStatus(false); }, 45000);
    inject(DestroyRef).onDestroy(() => { clearInterval(timer); this.run++; });
    // the same effects read again must not ask for the pictures that are already on the way
    const all = computed(() => this.templates ? this.store.data()!.templates : this.store.data()!.items);
    const wanted = computed(() => JSON.stringify(all().map(i => key(this.store.device(), i))));
    effect(() => {
      wanted();
      untracked(() => void this.fetch(all(), this.store.device()));
    });
    afterNextRender(() => scrollTo(0, scrolled[this.templates ? '/templates' : '/library'] ?? 0));
  }

  /** The thumbnails of `items`: the kept ones first, then the missing ones, what is shown on top of the page first. */
  private async fetch(items: Item[], device: string) {
    const run = ++this.run;
    if (!device || !items.length) return;
    try {
      // cheap: tells which pictures are still right after a change of a layout, a shape or a palette
      const k = await api<ClipKeys>('wizard/clips/keys', { device, items });
      if (run !== this.run) return;
      const id = new Map(items.map((i, at) => [i, k.keys[at]]));
      const stale = items.filter(i => clips.get(key(device, i))?.id !== id.get(i));
      const kept = await recallClips(stale.map(i => id.get(i)!));
      if (run !== this.run) return;
      const todo = new Set<Item>();
      for (const i of stale) {
        const frames = kept.get(id.get(i)!);
        if (frames) clips.set(key(device, i), { layout: k.layout, fps: k.fps, frames, id: id.get(i)! });
        else todo.add(i);
      }
      this.loaded.update(v => v + 1);
      while (todo.size && run === this.run) {
        const part = this.shownFirst(items).filter(i => todo.has(i)).slice(0, 12);
        const r = await api<Clips>('wizard/clips', { device, items: part });
        const unpacked = await Promise.all(r.clips.map(c => unpackClip(c, r.layout.length)));
        const fresh: [string, Uint8Array[]][] = [];
        part.forEach((i, at) => {
          const clip = { layout: r.layout, fps: r.fps, frames: unpacked[at], id: r.keys[at] };
          clips.set(key(device, i), clip);
          if (clip.id) fresh.push([clip.id, clip.frames]);
          todo.delete(i);
        });
        void keepClips(fresh);
        this.loaded.update(v => v + 1);
      }
    } catch (e) { this.store.fail(e); return; }
    while (clips.size > 600) clips.delete(clips.keys().next().value!);
  }

  /** In the order of the page: what the filter lets through, the user's effects, then those of the add-on, both sorted. */
  private shownFirst(items: Item[]): Item[] {
    const q = this.filter().toLowerCase();
    const rank = (i: Item) => (i.name.toLowerCase().includes(q) ? 0 : 2) + (i.origin === 'addon' ? 1 : 0);
    return [...this.store.sorted(this.sort(), items)].sort((a, b) => rank(a) - rank(b));
  }

  setSort(v: string) {
    this.sort.set(v);
    try { localStorage.setItem('library-sort', v); } catch { /* no storage */ }
  }

  resume() { void this.router.navigate(['/library/edit']); }

  edit(item: Item) { void openEffect(this.store, this.dialog, this.router, item); }

  /** A press outside of the buttons folds them. */
  protected fold(e: Event) {
    if (!(e.target as HTMLElement).closest('.fabs')) this.dial.set(false);
  }

  toTemplates() { void this.router.navigate(['/templates']); }

  /** To the editor with a new effect made from `source`. */
  async make(source: Item | null) {
    if (!await discard(this.store, this.dialog)) return;
    this.store.create(source);
    this.resume();
  }

  async play(name: string) {
    if (!this.store.device()) { this.store.say(t('No garland configured.')); return; }
    try {
      await api('live/play', { scene: name, devices: [this.store.device()], restart: true });
      this.store.say(t('Playing "{name}" on {dev}.', { name, dev: this.store.device() }));
    } catch (e) { this.store.fail(e); }
    void this.store.loadStatus();
  }

  async remove(name: string) {
    if (await confirm(this.dialog, t('Delete "{name}"?', { name }), t('Delete'))) await this.store.remove(name);
  }
}
