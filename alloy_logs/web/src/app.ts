import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import logo from '../../ui/src/assets/alloy-logo.svg';
import { BUTTONS } from '../../ui/src/model/controls.ts';
import { componentEdges, components } from '../../ui/src/model/graph.ts';
import { AddBlock } from './add.ts';
import type { Created } from './add.ts';
import { ChangePanel } from './change.ts';
import type { Change } from './change.ts';
import { Data } from './data.ts';
import { Graph } from './graph.ts';
import type { Direction } from './graph.ts';
import { Panel } from './panel.ts';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

/** The page is `#/` (components) or `#/<page>/<component id>`; the latter are not ported yet. */
function route(): string | undefined {
  const found = /^#\/(?:process|rules)\/(.*)$/.exec(location.hash);
  return found ? decodeURIComponent(found[1]) : undefined;
}

/** What the side panel shows. */
type Shown = { kind: 'component'; id: string } | { kind: 'add' } | Change;

@Component({
  selector: 'app-root',
  imports: [AddBlock, ChangePanel, Graph, MatProgressBarModule, Panel, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:hashchange)': 'navigate()', '(window:beforeunload)': 'leaving($event)' },
  template: `
    <header class="navbar">
      <a class="logo" href="../"><img [src]="logo" alt="Grafana Alloy Logo" title="Grafana Alloy"></a>
      <nav>
        <a href="../">Alloy UI</a>
        <a href="#/">Pipeline</a>
        @if (current(); as id) { <span>{{ id }}</span> }
      </nav>
      <a href="api/download" download [appTip]="download.hint('')">{{ download.label }}</a>
    </header>
    @if (data.error()) { <p class="banner">Cannot load the pipeline: {{ data.error() }}</p> }
    @if (data.pipeline()?.stale) { <p class="banner">The files changed since the add-on started: Alloy still runs the previous version.</p> }
    @for (error of fileErrors(); track $index) { <p class="banner">{{ error }}</p> }
    @if (blocked()) { <p class="banner blocked">Save or discard the changes first.</p> }
    @if (saved()) {
      <p class="banner saved">Saved {{ saved() }}. An error at run time shows as a red component.
        <button type="button" (click)="saved.set('')">OK</button></p>
    }
    <main>
      @if (current() !== undefined) {
        <p class="missing">The page of this component is not ported yet. <a href="#/">Back to the pipeline</a></p>
      } @else if (data.pipeline()) {
        @for (key of [shape()]; track key) {
          <app-graph [components]="all()" [links]="links()" [nowhere]="nowhere()" [(direction)]="direction" [wiring]="wiring()"
            (opened)="open({ kind: 'component', id: $event })" (add)="open({ kind: 'add' })"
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
  protected readonly current = signal(route());
  protected readonly direction = signal<Direction>('TB');
  protected readonly panel = signal<Shown | undefined>(undefined);
  private readonly unsaved = inject(Unsaved);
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
  protected readonly wiring = computed(() => (this.data.pipeline()?.editable ? this.data.wiring() : undefined));
  protected readonly nowhere = computed(() => this.data.wiring().sendsNowhere());
  protected readonly fileErrors = computed(() => this.data.pipeline()?.files.flatMap((f) => (f.error ? [f.error] : [])) ?? []);

  protected navigate() {
    this.current.set(route());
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
    if (change.kind === 'delete' && change.id === this.current()) location.hash = '#/';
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
    if (this.unsaved.dirty()) event.preventDefault();
  }
}
