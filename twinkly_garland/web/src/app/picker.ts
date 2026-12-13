// The page "Sensors": which entities of Home Assistant the editor offers. Two panels side by side on a wide screen (all
// the others on the left, the selected ones on the right), two tabs on a narrow one.
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Entity, Stats, api } from './api';
import { low, n, t } from './i18n';
import { wide } from './nav';
import { Store } from './store';

const PAGE = 100;  // rows drawn at once, more on scroll: a home has well over a thousand entities
const ALL = '*';
const domain = (id: string) => id.split('.')[0];
// two decimals: a counter like 650.096 keeps its range; small numbers keep three digits
const num = (v: number) => Math.abs(v) >= 1 ? +v.toFixed(2) : +v.toPrecision(3);
const names = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b));

/** The orders of both lists. A number goes the largest first; an entity without it goes to the end either way. */
const SORTS = [['name', n('by name')], ['value', n('by value now')], ['changes', n('by how often it changes')], ['range', n('by width of the range')], ['peaks', n('by number of peaks')]] as const;
type Sort = typeof SORTS[number][0];
/** A few peaks a day are events; many are a restless sensor. */
const MANY = 20;
const PEAKS = [['*', n('any peaks')], ['rare', n('rare peaks (1 to 20)')], ['many', n('many peaks (over 20)')], ['none', n('no peaks')]] as const;
type Peaks = typeof PEAKS[number][0];

interface Row { entity_id: string; entity: Entity | null }
const title = (r: Row) => r.entity?.name || r.entity_id;

@Component({
  selector: 'app-picker',
  imports: [NgTemplateOutlet, MatButtonModule, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatSelectModule, MatTooltipModule],
  templateUrl: './picker.html',
  styleUrl: './picker.scss',
})
export class Picker {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly wide = wide;
  protected readonly ALL = ALL;
  protected readonly query = signal('');
  protected readonly area = signal(ALL);
  protected readonly type = signal(ALL);
  protected readonly SORTS = SORTS;
  protected readonly PEAKS = PEAKS;
  protected readonly peaks = signal<Peaks>('*');
  protected readonly sort = signal<Sort>('name');
  protected readonly reversed = signal(false);
  /** What the entities did during the last day; null while it is read (a few seconds). */
  protected readonly stats = signal<Record<string, Stats> | null>(null);
  protected readonly noStats = signal(false);
  /** The tab of a narrow screen. */
  protected readonly tab = signal<'selected' | 'add'>('selected');

  protected readonly ready = computed(() => this.store.picked() !== null && this.store.entities().size > 0);
  private readonly list = computed(() => [...this.store.entities().values()]);
  protected readonly areas = computed(() => names(this.list().map(e => e.area).filter(Boolean)));
  protected readonly types = computed(() => names(this.list().map(e => domain(e.entity_id))));

  /** What can still be added, after the search and the filters. */
  protected readonly others = computed(() => {
    const q = this.query().trim().toLowerCase(), area = this.area(), type = this.type(), picked = this.store.picked();
    const peaks = this.peaks(), stats = this.stats();
    const fits = (id: string) => {
      if (peaks === '*' || !stats) return true;
      const k = stats[id]?.peaks ?? 0;
      return peaks === 'none' ? k === 0 : peaks === 'rare' ? k > 0 && k <= MANY : k > MANY;
    };
    return this.list().filter(e => !picked?.has(e.entity_id) && (area === ALL || e.area === area)
      && (type === ALL || domain(e.entity_id) === type) && fits(e.entity_id)
      && (!q || e.entity_id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)))
      .map(e => ({ entity_id: e.entity_id, entity: e })).sort(this.order());
  });
  /** How many of them are drawn: from the start again after another search or filter. */
  protected readonly limit = linkedSignal({ source: () => [this.query(), this.area(), this.type(), this.peaks(), this.sort(), this.reversed()].join('\n'), computation: () => PAGE });
  protected readonly shown = computed<Row[]>(() => this.others().slice(0, this.limit()));

  /** The selected ones, all of them: the filters are for the other list. */
  protected readonly selected = computed<Row[]>(() => {
    const all = this.store.entities();
    return [...this.store.picked() ?? []].map(id => ({ entity_id: id, entity: all.get(id) ?? null }))
      .sort(this.order());
  });

  constructor() {
    void this.store.loadEntities();
    void this.loadStats();
  }

  private async loadStats() {
    try { this.stats.set(await api<Record<string, Stats>>('sensors/stats')); } catch (e) {
      this.noStats.set(true);
      this.store.fail(e);
    }
  }

  private order(): (a: Row, b: Row) => number {
    const sort = this.sort(), flip = this.reversed() ? -1 : 1, stats = this.stats() ?? {};
    const byName = (a: Row, b: Row) => title(a).localeCompare(title(b));
    if (sort === 'name') return (a, b) => flip * byName(a, b);
    const key = (r: Row): number | null => {
      if (sort === 'value') return r.entity && r.entity.state.trim() !== '' && Number.isFinite(+r.entity.state) ? +r.entity.state : null;
      const s = stats[r.entity_id];
      if (!s) return null;
      return sort === 'changes' ? s.changes : sort === 'peaks' ? s.peaks : s.lo === null ? null : s.hi! - s.lo;
    };
    return (a, b) => {
      const x = key(a), y = key(b);
      if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
      return flip * (y - x) || byName(a, b);
    };
  }

  /** The line about the last day: the range of a number, how often the state changed. */
  protected moved(r: Row): string {
    const all = this.stats();
    if (!all) return this.noStats() ? '' : t('reading the last 24 hours...');
    const s = all[r.entity_id];
    if (!s) return t('no history');
    const parts: string[] = [];
    if (s.lo !== null && s.lo === s.hi) { /* one number all day: "did not change" says it */ }
    else if (s.lo !== null) parts.push(t('from {from} to {to}', { from: num(s.lo), to: num(s.hi!) }) + (r.entity?.unit ? ' ' + r.entity.unit : ''));
    else if (s.values > 1) parts.push(t('different values: {n}', { n: s.values }));
    if (!s.changes) parts.push(t('did not change'));
    else parts.push(t('changes: {n}, about every {period}', { n: s.changes, period: low(this.period(86400 / s.changes)) }));
    if (s.peaks) parts.push(t('peaks: {n}', { n: s.peaks }));
    return t('24 h: {what}', { what: parts.map(low).join(' · ') });
  }

  /** The small chart of the day: the band between the lowest and the highest value of every quarter of an hour. */
  protected chart(id: string): string {
    const s = this.stats()?.[id];
    if (!s?.chart.length) return '';
    const y = (v: number) => (22 - (v - s.lo!) / (s.hi! - s.lo!) * 20).toFixed(1);
    const top = s.chart.map((c, i) => `${i},${y(c[1])}`), bottom = s.chart.map((c, i) => `${i},${y(c[0])}`).reverse();
    return [...top, ...bottom].join(' ');
  }

  private period(seconds: number): string {
    if (seconds < 90) return t('{n} s', { n: Math.max(1, Math.round(seconds)) });
    if (seconds < 5400) return t('{n} min', { n: Math.round(seconds / 60) });
    return t('{n} h', { n: Math.round(seconds / 3600) });
  }

  protected scrolled(el: HTMLElement) {
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 300 && this.limit() < this.others().length) this.limit.update(n => n + PAGE);
  }
}
