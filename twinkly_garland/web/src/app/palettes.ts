// The palettes: the list and the editor of one; the built-in ones are read-only.
// Beside each other on a wide screen; on a narrow one the editor is a page of its own (#/palettes/edit).
import { Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatRippleModule } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { Palette, api, stopsCss } from './api';
import { confirm } from './confirm';
import { Fine } from './fine';
import { Help } from './help';
import { t, tServer } from './i18n';
import { clearClips } from './library';
import { scrolled, wide } from './nav';
import { Store } from './store';

type Stop = [number, string];
interface Draft { orig: string | null; builtin: boolean; name: string; stops: Stop[] }

// kept while the page is open: another section and back shows the palette as it was left
export const draft = signal<Draft | null>(null);
const saved = signal('');  // the draft as it is in the add-on; empty for a new one
const text = (d: Draft) => JSON.stringify([d.name, d.stops]);
const copy = (stops: Stop[]): Stop[] => stops.map(s => [s[0], s[1]]);
const sorted = (stops: Stop[]) => copy(stops).sort((a, b) => a[0] - b[0]);

@Component({
  selector: 'app-palettes',
  imports: [Fine, Help, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatRippleModule,
    MatSliderModule, MatTooltipModule],
  templateUrl: './palettes.html',
  styleUrl: './palettes.scss',
})
export class Palettes {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  protected readonly t = t;
  protected readonly wide = wide;
  protected readonly draft = draft;
  protected readonly round = Math.round;
  protected readonly percent = (v: number) => Math.round(v * 100) + '%';

  private readonly url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd),
    map(e => e.urlAfterRedirects)), { initialValue: this.router.url });
  /** A narrow screen shows one of the two. */
  protected readonly editor = computed(() => wide() || (this.url() === '/palettes/edit' && draft() !== null));
  protected readonly list = computed(() => wide() || !this.editor());
  protected readonly dirty = computed(() => { const d = draft(); return !!d && !d.builtin && text(d) !== saved(); });
  protected readonly bar = computed(() => stopsCss(sorted(draft()?.stops ?? [])));
  protected readonly palettes = computed(() => this.store.data()!.palettes.map(p =>
    ({ p, title: p.builtin ? t(p.name) : p.name, css: stopsCss(p.stops) })));

  constructor() {
    void this.store.refresh();
    afterNextRender(() => { if (this.url() === '/palettes') scrollTo(0, scrolled['/palettes'] ?? 0); });
  }

  private async discard() {
    return !this.dirty() || await confirm(this.dialog, t('Drop the unsaved changes of "{name}"?', { name: draft()!.name }), t('Discard'));
  }

  private show(d: Draft, isSaved: boolean) {
    draft.set(d);
    saved.set(isSaved ? text(d) : '');
    this.reveal();
  }

  private reveal() {
    if (!wide() && this.url() !== '/palettes/edit') void this.router.navigate(['/palettes/edit']);
  }

  async select(p: Palette) {
    // the palette with unsaved changes is opened as it was left
    if (this.dirty() && draft()!.orig === p.name) { this.reveal(); return; }
    if (!await this.discard()) return;
    this.show({ orig: p.name, builtin: !!p.builtin, name: p.name, stops: copy(p.stops) }, true);
  }

  private freeName(base: string): string {
    const taken = new Set(this.store.data()!.palettes.map(p => p.name));
    let name = base.slice(0, 32), k = 2;
    while (taken.has(name)) { const suffix = ` ${k++}`; name = base.slice(0, 32 - suffix.length) + suffix; }
    return name;
  }

  async create() {
    if (!await this.discard()) return;
    this.show({ orig: null, builtin: false, name: this.freeName('my palette'), stops: [[0, '#000000'], [1, '#ff8800']] }, false);
  }

  async duplicate() {
    const d = draft()!;
    if (!await this.discard()) return;
    this.show({ orig: null, builtin: false, name: this.freeName(d.name + ' copy'), stops: sorted(d.stops) }, false);
  }

  private change(fn: (d: Draft) => void) {
    const d = { ...draft()!, stops: copy(draft()!.stops) };
    fn(d);
    draft.set(d);
  }

  setName(name: string) { this.change(d => { d.name = name; }); }
  setPosition(i: number, v: number) { this.change(d => { d.stops[i][0] = v; }); }
  setColour(i: number, c: string) { this.change(d => { d.stops[i][1] = c; }); }
  // rows are put in order when one is added or removed, not under a finger on the slider
  addStop() { this.change(d => { d.stops = sorted([...d.stops, [0.5, '#ffffff']]); }); }
  removeStop(i: number) { this.change(d => { d.stops.splice(i, 1); d.stops = sorted(d.stops); }); }

  private others(without: string | null) {
    return this.store.data()!.palettes.filter(p => !p.builtin && p.name !== without).map(p => ({ name: p.name, stops: p.stops }));
  }

  async save() {
    const d = draft()!, name = d.name.trim(), stops = sorted(d.stops);
    const renamed = d.orig && d.orig !== name ? d.orig : null;
    const query = renamed ? `?renamed_from=${encodeURIComponent(renamed)}&renamed_to=${encodeURIComponent(name)}` : '';
    try {
      // effects that used the old name keep working
      await api('palettes' + query, [...this.others(d.orig), { name, stops }], 'PUT');
    } catch (e) {
      this.store.say(t('Not saved: {error}', { error: tServer((e as Error).message) }), 8000);
      return;
    }
    if (renamed) this.store.renamePalette(renamed, name);
    await this.store.refresh();
    clearClips();
    const next = { orig: name, builtin: false, name, stops };
    draft.set(next);
    saved.set(text(next));
    this.store.say(t('Palette saved.'));
  }

  async remove() {
    const name = draft()!.orig!;
    if (!await confirm(this.dialog, t('Delete palette "{name}"? Effects that use it fall back to rainbow.', { name }), t('Delete'))) return;
    try { await api('palettes', this.others(name), 'PUT'); } catch (e) { this.store.fail(e); return; }
    await this.store.refresh();
    clearClips();
    draft.set(null);
    if (!wide()) void this.router.navigate(['/palettes']);
  }
}
