// The Library: every saved effect with a moving thumbnail; make, play, edit, delete.
import { Component, DestroyRef, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatRippleModule } from '@angular/material/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Clips, Item, api, bytes } from './api';
import { confirm } from './confirm';
import { Help } from './help';
import { low, n, t } from './i18n';
import { Leds } from './leds';
import { scrolled } from './nav';
import { Store } from './store';

const SORTS: [string, string][] = [['saved', n('as saved')], ['name', n('by name')], ['pattern', n('by base pattern')]];

interface Clip { layout: [number, number][]; fps: number; frames: Uint8Array[] }
// kept while the page is open: coming back from the editor draws at once
const clips = new Map<string, Clip>();
const key = (device: string, i: Item) => JSON.stringify([device, i.layers, i.colors, i.brightness, i.bind]);
const stored = () => { try { return localStorage.getItem('library-sort'); } catch { return null; } };

/** The pictures of the effects are drawn again: a layout, a shape or a palette changed. */
export const clearClips = () => clips.clear();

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

/** "Create effect": from scratch (null), the page of templates or a copy of an effect; closed without a choice: nothing or ''. */
@Component({
  selector: 'app-create',
  imports: [Help, MatButtonModule, MatDialogModule, MatIconModule, MatListModule],
  template: `
    <h2 mat-dialog-title>{{ t('Create effect') }} <app-help keys="new_effect" title="Create effect" /></h2>
    <mat-dialog-content>
      <div class="row">
        <button matButton="filled" type="button" cdkFocusInitial [mat-dialog-close]="null"><mat-icon>add</mat-icon> {{ t('From scratch') }}</button>
        <button matButton="outlined" type="button" mat-dialog-close="templates"><mat-icon>dashboard</mat-icon> {{ t('From a template') }}</button>
      </div>
      @if (items.length) {
        <p class="muted">{{ t('or from an existing effect:') }}</p>
        <mat-action-list>
          @for (i of items; track i.name) { <button mat-list-item type="button" [mat-dialog-close]="i">{{ i.name }}</button> }
        </mat-action-list>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button matButton mat-dialog-close="">{{ t('Cancel') }}</button></mat-dialog-actions>`,
})
export class Create {
  protected readonly t = t;
  private store = inject(Store);
  readonly items = this.store.sorted(stored() ?? 'saved');
}

@Component({
  selector: 'app-library',
  imports: [Help, Leds, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule,
    MatProgressSpinnerModule, MatRippleModule, MatTooltipModule],
  templateUrl: './library.html',
  styleUrl: './library.scss',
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

  private async fetch(items: Item[], device: string) {
    const run = ++this.run;
    if (!device) return;
    const todo = items.filter(i => !clips.has(key(device, i)));
    for (let from = 0; from < todo.length && run === this.run; from += 12) {
      const part = todo.slice(from, from + 12);
      try {
        const r = await api<Clips>('wizard/clips', { device, items: part });
        part.forEach((i, k) => clips.set(key(device, i), { layout: r.layout, fps: r.fps, frames: r.clips[k].map(bytes) }));
      } catch (e) { this.store.fail(e); return; }
      this.loaded.update(v => v + 1);
    }
    while (clips.size > 240) clips.delete(clips.keys().next().value!);
  }

  setSort(v: string) {
    this.sort.set(v);
    try { localStorage.setItem('library-sort', v); } catch { /* no storage */ }
  }

  resume() { void this.router.navigate(['/library/edit']); }

  edit(item: Item) { void openEffect(this.store, this.dialog, this.router, item); }

  async create() {
    const source: Item | 'templates' | null | '' | undefined = await firstValueFrom(
      this.dialog.open(Create, { width: '420px', maxWidth: '95vw' }).afterClosed());
    if (source === undefined || source === '') return;
    if (source === 'templates') await this.router.navigate(['/templates']);
    else await this.make(source);
  }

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
