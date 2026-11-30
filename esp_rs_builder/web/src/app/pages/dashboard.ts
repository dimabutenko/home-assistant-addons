import { DatePipe } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ApiClient, ApiError } from '../api/api';
import { DeviceSummary, Diagnostic } from '../api/types';
import { BuildActions } from '../build/build-actions';
import { Confirm } from '../shared/confirm-dialog';
import { Notify } from '../shared/notify.service';
import { PILL_LABELS, PillState, StatusPill } from '../shared/status-pill';
import {
  DashboardState,
  PILL_STATES,
  SortKey,
  boardsOf,
  dashboardStateToParams,
  filterDevices,
  parseDashboardState,
  pillState,
  sortDevices,
} from './dashboard-logic';
import { IdDialog, IdDialogData } from './id-dialog';

interface Column {
  key: SortKey;
  label: string;
}

@Component({
  selector: 'app-dashboard',
  imports: [
    DatePipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    RouterLink,
    StatusPill,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  host: { '(window:focus)': 'reload()' },
})
export class Dashboard {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(Confirm);
  private readonly notify = inject(Notify);
  private readonly builds = inject(BuildActions);

  protected readonly pillStates = PILL_STATES;
  protected readonly pillLabels = PILL_LABELS;
  protected readonly columns: Column[] = [
    { key: 'name', label: 'Name' },
    { key: 'board', label: 'Board' },
    { key: 'state', label: 'Build state' },
    { key: 'modified', label: 'Modified' },
  ];

  /** View state lives in the hash query: `#/?view=table&q=...`. */
  protected readonly state = toSignal(inject(ActivatedRoute).queryParams.pipe(map(parseDashboardState)), {
    initialValue: parseDashboardState({}),
  });

  /** What the search box shows: updated at once on typing, the URL follows (a value that came back from the router must not overwrite fast typing). */
  protected readonly query = linkedSignal(() => this.state().q);

  protected readonly devices = signal<DeviceSummary[]>([]);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal('');
  protected readonly selecting = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  protected readonly boards = computed(() => boardsOf(this.devices()));
  protected readonly visible = computed(() => {
    const s = this.state();
    return sortDevices(filterDevices(this.devices(), { ...s, q: this.query() }), s.sort, s.dir);
  });
  protected readonly filterCount = computed(() => this.state().states.length + this.state().boards.length);
  protected readonly ids = computed(() => this.devices().map((d) => d.id));

  constructor() {
    void this.reload();
  }

  /** Re-fetch on focus and after each action; no polling. */
  async reload(): Promise<void> {
    try {
      const all = await this.api.devices();
      this.devices.set(all);
      this.loadError.set('');
      // A device removed elsewhere cannot stay selected.
      const present = new Set(all.map((d) => d.id));
      this.selected.update((s) => new Set([...s].filter((id) => present.has(id))));
    } catch (e) {
      this.loadError.set(message(e));
    } finally {
      this.loaded.set(true);
    }
  }

  protected pill(d: DeviceSummary): PillState {
    return pillState(d);
  }

  // ---- URL state --------------------------------------------------------------------------
  protected update(patch: Partial<DashboardState>): void {
    void this.router.navigate([], { queryParams: dashboardStateToParams({ ...this.state(), ...patch }), replaceUrl: true });
  }

  protected setQuery(e: Event): void {
    const q = (e.target as HTMLInputElement).value;
    this.query.set(q);
    this.update({ q });
  }

  protected toggleIn<K extends 'states' | 'boards'>(key: K, value: DashboardState[K][number]): void {
    const list = this.state()[key] as string[];
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    this.update({ [key]: next } as Partial<DashboardState>);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.update({ states: [], boards: [], q: '' });
  }

  protected sortBy(key: SortKey): void {
    const s = this.state();
    this.update(s.sort === key ? { dir: s.dir === 'asc' ? 'desc' : 'asc' } : { sort: key, dir: key === 'modified' ? 'desc' : 'asc' });
  }

  protected ariaSort(key: SortKey): 'ascending' | 'descending' | 'none' {
    const s = this.state();
    return s.sort !== key ? 'none' : s.dir === 'asc' ? 'ascending' : 'descending';
  }

  // ---- selection --------------------------------------------------------------------------
  protected toggleSelecting(): void {
    this.selecting.update((v) => !v);
    this.selected.set(new Set());
  }

  protected toggleSelected(id: string): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected selectAll(): void {
    const all = this.visible().map((d) => d.id);
    this.selected.set(this.selected().size === all.length ? new Set() : new Set(all));
  }

  async deleteSelected(): Promise<void> {
    const ids = [...this.selected()];
    if (!ids.length) return;
    const ok = await this.confirm.ask({
      title: `Delete ${ids.length} device${ids.length === 1 ? '' : 's'}?`,
      message: `${ids.join(', ')} will be removed from the add-on. This cannot be undone.`,
      confirm: 'Delete',
      danger: true,
    });
    if (!ok) return;
    const failed: string[] = [];
    for (const id of ids) {
      try {
        await this.api.deleteDevice(id);
      } catch {
        failed.push(id);
      }
    }
    this.selected.set(new Set(failed));
    if (failed.length) this.notify.error(`Could not delete: ${failed.join(', ')}`);
    else {
      this.notify.info(`Deleted ${ids.length} device${ids.length === 1 ? '' : 's'}`);
      this.selecting.set(false);
    }
    await this.reload();
  }

  // ---- per-device actions -----------------------------------------------------------------
  async rename(d: DeviceSummary): Promise<void> {
    const to = await this.askId({ title: `Rename ${d.id}`, confirm: 'Rename', own: d.id, initial: d.id });
    if (to) await this.run(() => this.api.renameDevice(d.id, to), `Renamed to ${to}`);
  }

  async clone(d: DeviceSummary): Promise<void> {
    const to = await this.askId({ title: `Clone ${d.id}`, confirm: 'Clone', initial: `${d.id}-copy`.slice(0, 63) });
    if (to) await this.run(() => this.api.cloneDevice(d.id, to), `Cloned to ${to}`);
  }

  async remove(d: DeviceSummary): Promise<void> {
    const ok = await this.confirm.ask({
      title: `Delete ${d.name}?`,
      message: `${d.id}.yaml will be removed from the add-on. This cannot be undone.`,
      confirm: 'Delete',
      danger: true,
    });
    if (ok) await this.run(() => this.api.deleteDevice(d.id), `Deleted ${d.id}`);
  }

  async downloadYaml(d: DeviceSummary): Promise<void> {
    try {
      const text = await this.api.deviceYaml(d.id);
      const url = URL.createObjectURL(new Blob([text], { type: 'text/yaml' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${d.id}.yaml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      this.notify.error(message(e));
    }
  }

  async install(d: DeviceSummary): Promise<void> {
    const yaml = await this.savedYaml(d);
    if (yaml !== null) await this.builds.install(d.id, yaml);
  }

  async build(d: DeviceSummary): Promise<void> {
    const yaml = await this.savedYaml(d);
    if (yaml !== null) this.builds.build(d.id, yaml);
  }

  logs(d: DeviceSummary): void {
    this.builds.logs(d.id);
  }

  history(d: DeviceSummary): void {
    this.builds.history(d.id);
  }

  downloadFirmware(d: DeviceSummary): void {
    void this.builds.downloadLatest(d.id);
  }

  private async savedYaml(d: DeviceSummary): Promise<string | null> {
    try {
      return await this.api.deviceYaml(d.id);
    } catch (e) {
      this.notify.error(message(e));
      return null;
    }
  }

  async validate(d: DeviceSummary): Promise<void> {
    try {
      const diags: Diagnostic[] = await this.api.validate(await this.api.deviceYaml(d.id));
      const errors = diags.filter((x) => x.severity === 'error').length;
      const warnings = diags.length - errors;
      if (!diags.length) this.notify.info(`${d.id}: no problems found`);
      else this.notify.error(`${d.id}: ${errors} error(s), ${warnings} warning(s). First: ${diags[0].path ? diags[0].path + ': ' : ''}${diags[0].message}`);
    } catch (e) {
      this.notify.error(message(e));
    }
  }

  /** The guided flow (board picker, name, Wi-Fi) lives at `#/new`. */
  create(): void {
    void this.router.navigate(['/new']);
  }

  private async askId(base: Omit<IdDialogData, 'existing'>): Promise<string | undefined> {
    // Re-read first so the live conflict check sees what is stored now.
    await this.reload();
    const ref = this.dialog.open<IdDialog, IdDialogData, string>(IdDialog, {
      width: '440px',
      data: { ...base, existing: this.ids() },
    });
    return new Promise((res) => ref.afterClosed().subscribe(res));
  }

  private async run(action: () => Promise<void>, done: string): Promise<void> {
    try {
      await action();
      this.notify.info(done);
    } catch (e) {
      this.notify.error(message(e));
    }
    await this.reload();
  }
}

function message(e: unknown): string {
  return e instanceof ApiError ? e.message : 'Something went wrong';
}
