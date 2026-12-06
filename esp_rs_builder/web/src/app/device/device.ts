import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, CanDeactivateFn, Router } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ApiClient } from '../api/api';
import { BoardSchema } from '../api/types';
import {
  EditorLayout,
  EditorState,
  NavGroup,
  editorStateToParams,
  parseEditorState,
} from '../editor-state';
import { BuildActions } from '../build/build-actions';
import { Confirm } from '../shared/confirm-dialog';
import { GroupHeader } from '../shared/group-header';
import { Prefs } from '../shared/prefs.service';
import { Notify } from '../shared/notify.service';
import { Tile } from '../shared/tile';
import { CodeEditor, Marker } from './code-editor';
import { AddComponentDialog, DiagnosticsDialog, UnsavedDialog, UnsavedChoice } from './device-dialogs';
import { FieldView } from './field';
import { FormContext } from './form-context';
import { Pinout } from './pinout';
import { Comp, Diag, Model, fieldsFor, fromConfig, groupDiagnostics, newInstance, toConfig, toYaml } from './model';
import {
  DEVICE_SECTION,
  Nav,
  NavTile,
  addInstance,
  allIds,
  badgeFor,
  buildNav,
  groupOf,
  knownPaths,
  removeInstance,
  validSection,
} from './nav-logic';
import { indexPaths, lineRange, locate, toMarkers } from './yamlpos';

const EMPTY: Model = { board: '', name: '', sections: {}, extra: {} };

/** Router guard: ask before leaving with unsaved changes. */
export const leaveGuard: CanDeactivateFn<DevicePage> = (page) => page.canLeave();

@Component({
  selector: 'app-device-page',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    GroupHeader,
    Tile,
    CodeEditor,
    FieldView,
    Pinout,
    DatePipe,
  ],
  providers: [FormContext],
  templateUrl: './device.html',
  styleUrl: './device.scss',
})
export class DevicePage {
  private readonly api = inject(ApiClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(Confirm);
  private readonly notify = inject(Notify);
  private readonly builds = inject(BuildActions);
  protected readonly ctx = inject(FormContext);

  protected readonly id = toSignal(this.route.paramMap.pipe(map((p) => p.get('id') ?? '')), { initialValue: '' });
  private readonly query = toSignal(
    this.route.queryParamMap.pipe(
      map((q) => ({ layout: q.get('layout') ?? undefined, open: q.get('open') ?? undefined, section: q.get('section') ?? undefined })),
    ),
    { requireSync: true },
  );
  private readonly prefs = inject(Prefs);
  protected readonly view = computed<EditorState>(() => {
    const state = parseEditorState(this.query());
    // No valid `?layout=`: the user's default layout (settings dialog).
    return ['form', 'split', 'yaml'].includes(this.query().layout ?? '') ? state : { ...state, layout: this.prefs.layout() };
  });

  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly text = signal('');
  private readonly saved = signal('');
  protected readonly savedAt = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly model = signal<Model>(EMPTY);
  protected readonly parseError = signal<{ message: string; line: number; column: number } | null>(null);
  protected readonly diags = signal<Diag[]>([]);
  protected readonly boards = signal<BoardSchema[]>([]);
  protected readonly filter = signal('');
  protected readonly reveal = signal<{ from: number; to: number } | null>(null);
  private components: Comp[] = [];
  private loadedModified = 0;
  private noted = false;
  private parseTimer: ReturnType<typeof setTimeout> | undefined;
  private validateTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly dirty = computed(() => this.text() !== this.saved());
  protected readonly locked = computed(() => this.parseError() !== null);
  protected readonly nav = computed<Nav>(() => {
    this.ctx.rev();
    return buildNav(this.model(), this.components, this.filter());
  });
  protected readonly selected = computed<NavTile | null>(() => {
    const key = this.view().section;
    const nav = this.nav();
    return [...nav.core, ...nav.groups.flatMap((g) => g.tiles)].find((t) => t.key === key) ?? null;
  });
  protected readonly selectedFields = computed(() => {
    const inst = this.selected()?.instance;
    return inst ? fieldsFor(inst.comp['config'], inst.comp['pins']) : [];
  });
  protected readonly board = computed(() => this.boards().find((b) => b.id === this.model().board) ?? null);
  protected readonly markers = computed<Marker[]>(() => {
    const text = this.text();
    const err = this.parseError();
    if (err) {
      const r = err.line ? lineRange(text, err.line, err.column ?? 1) : lineRange(text, 1);
      return [{ ...r, severity: 'error', message: err.message }];
    }
    return toMarkers(text, this.diags()) as Marker[];
  });
  protected readonly errorCount = computed(() => this.diags().filter((d) => d.severity === 'error').length);
  protected readonly deviceSection = DEVICE_SECTION;

  constructor() {
    this.ctx.onChange = () => this.fromForm();
    this.ctx.currentText = () => this.text();
    effect(() => {
      const id = this.id();
      if (id) untracked(() => void this.load(id));
    });
    effect(() => {
      // Keep the open accordion in step with the selected section after a reload or a text edit.
      const key = this.view().section;
      const nav = this.nav();
      if (key && this.view().open !== groupOf(key, nav) && validSection(key, nav)) {
        untracked(() => this.go({ open: groupOf(key, nav) }));
      }
    });
  }

  // ---------- loading ----------

  protected async load(id: string): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const [yaml, boards, components, names, list] = await Promise.all([
        this.api.deviceYaml(id),
        this.api.boards(),
        this.api.components(),
        this.api.secretNames(),
        this.api.devices(),
      ]);
      this.boards.set(boards);
      this.components = components as Comp[];
      this.ctx.components = this.components;
      this.ctx.secretNames.set(names);
      this.loadedModified = list.find((d) => d.id === id)?.modified ?? 0;
      this.text.set(yaml);
      this.saved.set(yaml);
      this.savedAt.set(null);
      await this.runParse();
    } catch (e) {
      this.loadError.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.loading.set(false);
    }
  }

  // ---------- text <-> model ----------

  protected onEdited(text: string): void {
    this.text.set(text);
    clearTimeout(this.parseTimer);
    clearTimeout(this.validateTimer);
    this.parseTimer = setTimeout(() => void this.runParse(), 300);
  }

  private async runParse(): Promise<void> {
    const text = this.text();
    try {
      const res = await this.api.parse(text);
      if (text !== this.text()) return; // edited meanwhile; a newer parse is pending
      if (!res.ok) {
        this.parseError.set(res.error);
        this.diags.set([]);
        return;
      }
      this.parseError.set(null);
      this.setModel(fromConfig(res.config, this.components));
      await this.runValidate();
    } catch (e) {
      this.diags.set([{ severity: 'error', path: '', message: `Parse request failed: ${e instanceof Error ? e.message : e}` }]);
    }
  }

  private setModel(model: Model): void {
    this.model.set(model);
    this.ctx.model = model;
    this.ctx.board = this.boards().find((b) => b.id === model.board) ?? null;
    this.ctx.rev.update((n) => n + 1);
    this.refreshDiags();
  }

  private async runValidate(): Promise<Diag[]> {
    const text = this.text();
    let list: Diag[];
    try {
      list = await this.api.validate(text);
    } catch (e) {
      list = [{ severity: 'error', path: '', message: `Validation request failed: ${e instanceof Error ? e.message : e}` }];
    }
    if (text === this.text()) {
      this.diags.set(list);
      this.refreshDiags();
    }
    return list;
  }

  private refreshDiags(): void {
    const known = knownPaths(this.model(), this.components, (c) => fieldsFor(c['config'], c['pins']));
    this.ctx.diagnostics.set(groupDiagnostics(this.diags(), known));
  }

  /** A form edit: the model is fresher, so the emitter rewrites the text (comments and key order are not kept). */
  private fromForm(): void {
    if (this.locked()) return;
    const m = this.model();
    if (!this.noted && /^\s*#/m.test(this.text())) {
      this.noted = true;
      this.notify.info('Editing in a form rewrites the YAML: comments are not kept.');
    }
    this.ctx.board = this.boards().find((b) => b.id === m.board) ?? null;
    this.text.set(`${toYaml(toConfig(m, this.components))}\n`);
    clearTimeout(this.parseTimer);
    clearTimeout(this.validateTimer);
    this.validateTimer = setTimeout(() => void this.runValidate(), 400);
  }

  // ---------- navigation state ----------

  protected go(patch: Partial<EditorState>): void {
    const next = { ...this.view(), ...patch };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        ...editorStateToParams(next),
        layout: next.layout === this.prefs.layout() ? undefined : next.layout,
      },
      replaceUrl: true,
    });
  }

  protected setLayout(layout: EditorLayout): void {
    this.go({ layout });
  }

  protected openGroup(open: EditorState['open']): void {
    if (this.view().open !== open) this.go({ open });
  }

  protected select(key: string): void {
    this.go({ section: key, open: groupOf(key, this.nav()) });
    const text = this.text();
    const at = key === DEVICE_SECTION ? null : locate(text, key, indexPaths(text));
    this.reveal.set(at ? { from: at.from, to: at.to } : null);
  }

  protected badge(key: string) {
    return badgeFor(this.diags(), key);
  }

  protected total(groups: NavGroup[]): number {
    return groups.length;
  }

  protected asText(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  // ---------- device form ----------

  protected setName(value: string): void {
    this.model().name = value;
    this.ctx.changed();
  }

  protected setBoard(id: string): void {
    this.model().board = id;
    this.ctx.changed();
  }

  protected moreInfo(): string | null {
    const url = this.board()?.url;
    return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
  }

  // ---------- components ----------

  protected async addComponent(): Promise<void> {
    const m = this.model();
    const id = await firstValueFrom(
      this.dialog
        .open<AddComponentDialog, unknown, string>(AddComponentDialog, {
          width: '560px',
          data: { components: this.components, isAdded: (c: Comp) => Boolean(c['singleton']) && m.sections[c['yaml_key']] !== undefined },
        })
        .afterClosed(),
    );
    const comp = this.components.find((c) => c['id'] === id);
    if (!comp || this.locked()) return;
    const path = addInstance(m, comp, newInstance(comp, allIds(m, this.components)));
    this.ctx.changed();
    this.select(path);
  }

  protected async deleteSection(): Promise<void> {
    const inst = this.selected()?.instance;
    if (!inst || this.locked()) return;
    const ok = await this.confirm.ask({
      title: 'Delete section',
      message: `Remove "${inst.comp['title'] || inst.comp['id']}" (${inst.path}) from this device?`,
      confirm: 'Delete',
      danger: true,
    });
    if (!ok) return;
    removeInstance(this.model(), inst);
    this.go({ section: '' });
    this.reveal.set(null);
    this.ctx.changed();
  }

  // ---------- validate, save, leave ----------

  protected async validateNow(): Promise<void> {
    if (this.locked()) return;
    const list = await this.runValidate();
    this.dialog.open(DiagnosticsDialog, { width: '560px', data: list });
  }

  protected install(): void {
    void this.builds.install(this.id(), this.text(), this.dirty());
  }

  protected build(): void {
    this.builds.build(this.id(), this.text(), this.dirty());
  }

  protected logs(): void {
    this.builds.logs(this.id());
  }

  protected history(): void {
    this.builds.history(this.id());
  }

  protected downloadFirmware(): void {
    void this.builds.downloadLatest(this.id());
  }

  protected async save(): Promise<boolean> {
    if (this.saving() || !this.dirty()) return !this.dirty();
    this.saving.set(true);
    try {
      const current = (await this.api.devices()).find((d) => d.id === this.id());
      if (current && this.loadedModified && current.modified !== this.loadedModified) {
        const ok = await this.confirm.ask({
          title: 'Changed elsewhere',
          message: 'This device was saved from another tab or window after you opened it. Overwrite it with your version?',
          confirm: 'Overwrite',
          danger: true,
        });
        if (!ok) return false;
      }
      const text = this.text();
      await this.api.saveDevice(this.id(), text);
      this.saved.set(text);
      this.savedAt.set(Date.now());
      this.loadedModified = (await this.api.devices()).find((d) => d.id === this.id())?.modified ?? this.loadedModified;
      return true;
    } catch (e) {
      this.notify.error(`Cannot save: ${e instanceof Error ? e.message : e}`);
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  async canLeave(): Promise<boolean> {
    if (!this.dirty()) return true;
    const choice = await firstValueFrom(this.dialog.open<UnsavedDialog, unknown, UnsavedChoice>(UnsavedDialog, { width: '420px' }).afterClosed());
    if (choice === 'save') return this.save();
    return choice === 'discard';
  }

  @HostListener('window:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void this.save();
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onUnload(e: BeforeUnloadEvent): void {
    if (this.dirty()) e.preventDefault();
  }
}
