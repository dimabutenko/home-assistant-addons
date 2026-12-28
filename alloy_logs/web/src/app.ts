import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import logo from './assets/alloy-logo.svg';
import { locate } from './model/chain.ts';
import type { Item, Place } from './model/chain.ts';
import { createComponent } from './model/component.ts';
import type { Page } from './model/component.ts';
import { BUTTONS, PENDING } from './model/controls.ts';
import { componentEdges, components } from './model/graph.ts';
import { AddBlock } from './add.ts';
import { BlockDraft } from './block-draft.ts';
import { Definition, DefinitionReview } from './definition.ts';
import type { Created } from './add.ts';
import { ChangePanel } from './change.ts';
import type { Change } from './change.ts';
import { Data } from './data.ts';
import { Debug } from './debug.ts';
import { Editor } from './editor.ts';
import { Graph } from './graph.ts';
import { Live } from './live.ts';
import type { Direction } from './graph.ts';
import { MakeBlock } from './make-block.ts';
import { Panel } from './panel.ts';
import { NewRule, RulePanel } from './rule-panel.ts';
import { Rules } from './rules.ts';
import { Review } from './save.ts';
import { Side } from './side.ts';
import { NewStage, StagePanel } from './stage-panel.ts';
import { Stages } from './stages.ts';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

interface Route {
  page: Page | 'debug' | 'live' | 'block';
  id: string;
  /** The stage or rule to open, by its position: "31.2". */
  stage?: string;
}

/** The page is `#/` (components), `#/block/<id of a reusable block>`, `#/<page>/<component id>`, `#/live/<component id>` or `#/<process or rules>/<component id>/<position>`. */
function route(): Route | undefined {
  const found = /^#\/(process|rules|debug|live|block)\/([^/]*)(?:\/([\d.]+))?$/.exec(location.hash);
  return found ? { page: found[1] as Route['page'], id: decodeURIComponent(found[2]), stage: found[3] } : undefined;
}

/** What the side panel shows. */
type Shown =
  | { kind: 'component'; id: string }
  | { kind: 'add' }
  /** A stage or a rule, by the page. */
  | { kind: 'item'; key: number }
  | { kind: 'new-item'; place: Place }
  | { kind: 'review' }
  /** The review of a definition: of its changes, or of its removal. */
  | { kind: 'definition'; remove: boolean }
  /** A new block from these stages. */
  | { kind: 'make'; selected: number[] }
  | Change;

@Component({
  selector: 'app-root',
  imports: [
    AddBlock, ChangePanel, Debug, Definition, DefinitionReview, Graph, Live, MakeBlock, MatButtonModule, MatProgressBarModule, NewRule, NewStage, Panel, Review, RulePanel, Rules, Side,
    StagePanel, Stages, TipFor,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:hashchange)': 'navigate()', '(window:beforeunload)': 'leaving($event)' },
  template: `
    <header class="navbar">
      <a class="logo" href="#/"><img [src]="logo" alt="Grafana Alloy Logo" title="Grafana Alloy"></a>
      <nav>
        <a href="../graph">Alloy UI</a>
        <a href="#/">Pipeline</a>
        @if (debugLink(); as link) { <a class="debugger" [href]="link">Debugger</a> }
        @if (current(); as at) {
          <span>{{ at.id }}</span>
          @if (paged() && paged()!.page !== 'block') {
            <button type="button" class="component-settings" [appTip]="settings.hint('')" (click)="open({ kind: 'component', id: at.id })">
              {{ settings.label }}</button>
          }
        }
      </nav>
      <a href="api/download" download [appTip]="download.hint('')">{{ download.label }}</a>
    </header>
    @if (data.error()) { <p class="banner">Cannot load the pipeline: {{ data.error() }}</p> }
    @if (data.pipeline()?.stale) { <p class="banner">The files changed since the add-on started: Alloy still runs the previous version.</p> }
    @for (error of fileErrors(); track $index) { <p class="banner">{{ error }}</p> }
    @if (editor.changed(); as changed) {
      <div class="banner pending">
        <span [appTip]="pendingHint">Changes of {{ changed }} are not saved.</span>
        <button mat-flat-button type="button" class="review-pending" [appTip]="buttons.review.hint('')" [disabled]="unsaved.dirty()"
          (click)="open({ kind: 'review' })">{{ buttons.review.label }}</button>
        <button mat-stroked-button type="button" class="undo" [appTip]="buttons.undo.hint('')" [disabled]="unsaved.dirty()"
          (click)="undo()">{{ buttons.undo.label }}</button>
        <button mat-button type="button" class="discard" [appTip]="buttons.discardAll.hint('')" [disabled]="unsaved.dirty()"
          (click)="discard()">{{ buttons.discardAll.label }}</button>
      </div>
    }
    @if (draft.changed(); as changed) {
      @if (paged()?.id !== changed) {
        <div class="banner pending">
          <span>Changes of {{ changed }} are not saved.</span>
          <a [href]="'#/block/' + changed.slice(7, -7)">Open</a>
          <button mat-button type="button" [appTip]="buttons.discardAll.hint('')" [disabled]="unsaved.dirty()"
            (click)="draft.discard()">{{ buttons.discardAll.label }}</button>
        </div>
      }
    }
    @if (blocked()) { <p class="banner blocked">Save or discard the changes first.</p> }
    @if (saved()) {
      <p class="banner saved">Saved {{ saved() }}. An error at run time shows as a red component.
        <button type="button" (click)="saved.set('')">OK</button></p>
    }
    <main>
      @if (current()?.page === 'debug') {
        <app-debug [componentId]="current()!.id" />
      } @else if (current()?.page === 'live') {
        <app-live [componentId]="current()!.id" />
      } @else if (paged()?.page === 'process') {
        <app-stages [selected]="selected()" (picked)="open({ kind: 'item', key: $event })" (add)="addAtEnd()"
          (addAt)="open({ kind: 'new-item', place: $event })" (make)="open({ kind: 'make', selected: $event })" />
      } @else if (paged()?.page === 'block') {
        <app-stages [selected]="selected()" (picked)="open({ kind: 'item', key: $event })" (add)="addAtEnd()"
          (addAt)="open({ kind: 'new-item', place: $event })">
          <app-definition [name]="paged()!.id" (review)="open({ kind: 'definition', remove: false })"
            (removal)="open({ kind: 'definition', remove: true })" />
        </app-stages>
      } @else if (paged()?.page === 'rules') {
        <app-rules [selected]="selected()" (picked)="open({ kind: 'item', key: $event })" (add)="addAtEnd()" />
      } @else if (current() && data.pipeline()) {
        <p class="missing">
          No such {{ missing() }} in the files.
          <a href="#/">Back to the pipeline</a></p>
      } @else if (data.pipeline()) {
        @for (key of [shape()]; track key) {
          <app-graph [components]="all()" [links]="links()" [nowhere]="nowhere()" [(direction)]="direction" [wiring]="wiring()"
            (opened)="openComponent($event)" (add)="open({ kind: 'add' })"
            (connected)="open({ kind: 'connect', from: $event.from, to: $event.to })" (line)="open({ kind: 'line', line: $event })" />
        }
      } @else if (!data.error()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading the pipeline" />
      }
      <!-- Beside every page: unsaved input stays over a navigation. -->
      @for (shown of [panel()]; track shown) {
        @switch (shown?.kind) {
          @case ('component') {
            <app-panel [componentId]="$any(shown).id" (closed)="close()" (saved)="onSaved($event)" (reload)="reload()"
              (remove)="open({ kind: 'delete', id: $any(shown).id })" />
          }
          @case ('add') { <app-add (closed)="close()" (saved)="onCreated($event)" (reload)="reload()" /> }
          @case ('item') {
            @if (paged()?.page === 'rules') {
              <app-rule [key]="$any(shown).key" (closed)="close()" (addAt)="open({ kind: 'new-item', place: $event })"
                (copied)="open({ kind: 'item', key: $event })" (saved)="onSaved($event)" (reload)="reload()" />
            } @else {
              <app-stage [key]="$any(shown).key" (closed)="close()" (addAt)="open({ kind: 'new-item', place: $event })"
                (saved)="onSaved($event)" (reload)="reload()" />
            }
          }
          @case ('new-item') {
            @if (paged()?.page === 'rules') {
              <app-new-rule [place]="$any(shown).place" (closed)="close()" (added)="onAdded($any(shown).place, $event)" />
            } @else {
              <app-new-stage [place]="$any(shown).place" (closed)="close()" (added)="onAdded($any(shown).place, $event)" />
            }
          }
          @case ('definition') {
            @if (paged()?.page === 'block') {
              <app-definition-review [name]="paged()!.id" [remove]="$any(shown).remove" (closed)="close()"
                (saved)="onDefinitionSaved($any(shown).remove, $event)" (reload)="reloadDefinition()" />
            }
          }
          @case ('make') {
            <app-make-block [selected]="$any(shown).selected" (closed)="close()" (saved)="onSaved($event)" (reload)="reload()" />
          }
          @case ('review') {
            @if (editor.change(); as change) {
              <app-side [heading]="'Changes of ' + editor.changed()" [where]="change.name" (closed)="close()">
                @for (content of [change.content]; track content) {
                  <app-review #step [changes]="[change]" [ready]="true" (saved)="onPendingSaved($event)" (reload)="reloadAll()">
                    <button mat-stroked-button type="button" class="back" [disabled]="step.busy()" (click)="close()">Back</button>
                  </app-review>
                }
              </app-side>
            }
          }
          @case (undefined) {}
          @default {
            <app-change [change]="$any(shown)" (closed)="close()" (saved)="onChanged($any(shown), $event)" (reload)="reload()" />
          }
        }
      }
    </main>
  `,
})
export class App {
  protected readonly data = inject(Data);
  protected readonly logo = logo;
  protected readonly download = BUTTONS.download;
  private readonly address = signal(route());
  protected readonly editor = inject(Editor);
  protected readonly draft = inject(BlockDraft);
  protected readonly settings = BUTTONS.settings;
  protected readonly buttons = BUTTONS;
  protected readonly pendingHint = PENDING;
  private readonly stages = viewChild(Stages);
  private readonly rules = viewChild(Rules);
  protected readonly direction = signal<Direction>('TB');
  protected readonly panel = signal<Shown | undefined>(undefined);
  protected readonly unsaved = inject(Unsaved);
  // The page of a component stays under unsaved input, whatever the address says.
  protected readonly current = linkedSignal<{ address?: Route; dirty: boolean }, Route | undefined>({
    source: () => ({ address: this.address(), dirty: this.unsaved.dirty() }),
    computation: ({ address, dirty }, previous) => (dirty && previous?.value ? previous.value : address),
  });
  /** Another panel was asked for while input is unsaved. */
  protected readonly blocked = linkedSignal({ source: this.unsaved.dirty, computation: () => false });
  /** The files of the last save, for its banner. */
  protected readonly saved = signal('');

  protected readonly all = computed(() => components(this.data.pipeline() ?? { files: [] }));
  /** The lines between components that exist, each once. */
  protected readonly links = computed(() => {
    const ids = new Set(this.all().map((c) => c.id));
    const found = componentEdges(this.all()).filter((e) => ids.has(e.source) && ids.has(e.target));
    return [...new Map(found.map((e) => [e.id, e])).values()];
  });
  /** What the layout depends on. */
  protected readonly shape = computed(() => JSON.stringify([this.all().map((c) => c.id), this.links().map((l) => l.id)]));
  /** Absent: the page is read-only. */
  protected readonly wiring = computed(() => (this.editor.editable() ? this.data.wiring() : undefined));
  protected readonly nowhere = computed(() => this.data.wiring().sendsNowhere());
  protected readonly fileErrors = computed(() => this.data.pipeline()?.files.flatMap((f) => (f.error ? [f.error] : [])) ?? []);

  /** The component of the page, if the address names one that has it. */
  protected readonly paged = computed<Route | undefined>(() => {
    const at = this.current();
    if (at?.page === 'block') {
      const id = `blocks/${at.id}.stages`;
      return this.draft.current(id) ? { page: 'block', id } : undefined;
    }
    const component = at && this.all().find((c) => c.id === at.id);
    return component && createComponent(component).page === at!.page ? at : undefined;
  });
  /** The debugger of the loki.process of the page, else of the first one. */
  protected readonly debugLink = computed(() => {
    const processes = this.all().filter((c) => c.name === 'loki.process').map((c) => c.id);
    const at = this.current()?.id;
    const id = at && processes.includes(at) ? at : processes[0];
    return id ? `#/debug/${id}` : undefined;
  });
  protected readonly selected = computed(() => {
    const panel = this.panel();
    return panel?.kind === 'item' ? panel.key : undefined;
  });

  protected readonly missing = computed(() => {
    const page = this.current()?.page;
    return page === 'block' ? 'reusable block' : page === 'process' ? 'loki.process' : 'relabel component';
  });

  constructor() {
    effect(() => this.editor.componentId.set(this.paged()?.id));
    // The positions of the stages of a definition are those of one text: a change of it closes the panel.
    let shown = '';
    effect(() => {
      const at = this.paged();
      const version = at?.page === 'block' ? `${at.id} ${this.draft.version(at.id)}` : '';
      if (shown && version && version !== shown && version.startsWith(`${shown.split(' ')[0]} `)) {
        untracked(() => { if (!this.unsaved.dirty()) this.close(); });
      }
      shown = version;
    });
    // "Open in editor" of the debugger: once the stages or rules are listed, the address loses the position.
    effect(() => {
      const at = this.paged();
      if (!at?.stage || this.editor.componentId() !== at.id) return;
      const stages = this.stages();
      const tree = this.editor.tree();
      if (!tree.length) return;
      if (at.page === 'process' && stages) untracked(() => this.openStage(at, stages, tree));
      else if (at.page === 'rules' && this.rules()) untracked(() => this.openRule(at, tree));
    });
  }

  private openStage(at: Route, stages: Stages, tree: readonly Item[]) {
    let list = tree;
    let item: Item | undefined;
    for (const position of at.stage!.split('.')) {
      if (item) stages.open(item.key);
      item = list[Number(position) - 1];
      list = item?.children ?? [];
    }
    this.openPosition(at, item?.key);
  }

  private openRule(at: Route, tree: readonly Item[]) {
    this.openPosition(at, this.editor.chain()?.blocks([...tree])[Number(at.stage) - 1]?.start);
  }

  private openPosition(at: Route, key: number | undefined) {
    history.replaceState(null, '', `#/${at.page}/${at.id}`);
    this.address.set(route());
    if (key !== undefined) this.open({ kind: 'item', key });
  }

  /** A type with a page of its own opens it, another one its panel. */
  protected openComponent(id: string) {
    const component = this.all().find((c) => c.id === id);
    const page = component && createComponent(component).page;
    if (page) location.hash = `#/${page}/${id}`;
    else this.open({ kind: 'component', id });
  }

  protected addAtEnd() {
    this.open({ kind: 'new-item', place: { parent: null, index: this.editor.tree().length, side: 'after' } });
  }

  protected onDefinitionSaved(removed: boolean, files: string) {
    this.draft.discard();
    this.onSaved(files);
    if (removed) location.hash = '#/';
  }

  /** After a conflict: the changes belong to a text that is gone. */
  protected reloadDefinition() {
    this.draft.discard();
    this.reload();
  }

  /** The added block takes the panel over from its input, inside an open match. */
  protected onAdded(place: Place, key: number) {
    if (place.parent !== null) this.stages()?.open(place.parent);
    // In a definition the added stage gets its position with the new text.
    if (this.editor.drafting()) return this.close();
    this.panel.set({ kind: 'item', key });
  }

  protected undo() {
    this.editor.undo();
    const panel = this.panel();
    if (panel?.kind === 'new-item' || (panel?.kind === 'item' && !locate(this.editor.tree(), panel.key))) this.close();
  }

  protected discard() {
    this.editor.discard();
    this.close();
  }

  protected onPendingSaved(files: string) {
    this.editor.discard();
    this.onSaved(files);
  }

  /** After a conflict: the pending changes belong to a file that is gone. */
  protected reloadAll() {
    this.editor.discard();
    this.reload();
  }

  protected navigate() {
    this.address.set(route());
    if (!this.unsaved.dirty()) this.close();
  }

  protected open(next: Shown) {
    if (this.unsaved.dirty()) {
      this.blocked.set(JSON.stringify(next) !== JSON.stringify(this.panel()));
      return;
    }
    this.saved.set('');
    // The same component again keeps its panel.
    if (JSON.stringify(next) !== JSON.stringify(this.panel())) this.panel.set(next);
  }

  protected close() {
    this.panel.set(undefined);
  }

  protected onSaved(files: string) {
    this.saved.set(files);
    this.reload();
  }

  /** The route of a component that is gone leads back to the graph. */
  protected onChanged(change: Change, files: string) {
    this.onSaved(files);
    if (change.kind === 'delete' && change.id === this.current()?.id) location.hash = '#/';
  }

  /** Opens the new component: its page if the type has one, else its panel, once the files are read. */
  protected async onCreated({ files, id, page }: Created) {
    this.saved.set(files);
    this.close();
    await this.data.load();
    if (page) location.hash = `#/${page}/${id}`;
    else if (!this.panel()) this.panel.set({ kind: 'component', id });
  }

  protected reload() {
    this.close();
    void this.data.load();
  }

  protected leaving(event: BeforeUnloadEvent) {
    if (this.unsaved.dirty() || this.editor.changed() || this.draft.changed()) event.preventDefault();
  }
}
