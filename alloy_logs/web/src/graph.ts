// The component graph on @foblex/flow with a dagre layout (ARCHITECTURE.md, "Component graph").
import dagre from '@dagrejs/dagre';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, model, output, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { FCanvasComponent, FFlowModule, FZoomDirective, PointExtensions, provideFFlow, withA11y } from '@foblex/flow';
import { createComponent } from './model/component.ts';
import { BUTTONS, INPUTS, LINES, NOWHERE } from './model/controls.ts';
import type { Component as Block, ComponentEdge } from './model/graph.ts';
import { KINDS } from './model/kinds.ts';
import { lineRates } from './model/graph-rates.ts';
import type { StreamRate } from './model/graph-rates.ts';
import { split } from './model/live.ts';
import { LABELS, rate } from './model/metrics.ts';
import type { Counter } from './model/metrics.ts';
import type { Wiring } from './model/wiring.ts';
import { Data } from './data.ts';
import { TipFor, Tooltips } from './tooltip.ts';
import type { Tip } from './tooltip.ts';

// The size of .card in styles.scss.
const WIDTH = 224;
const HEIGHT = 84;

// The seconds over which Alloy counts for one rate of a line, and the wait before a cut stream is opened again.
const WINDOW = 5;
const PAUSE = 2000;

export type Direction = 'TB' | 'LR';

/** Own drawings: the page's CSP forbids an icon font from outside. */
export const ICONS: Record<string, string> = {
  rules: 'M4 6h16M7 12h10M10 18h4',
  source: 'M12 3v12m-5-5 5 5 5-5M5 20h14',
  processing: 'M4 8h16M4 16h16M9 5v6M15 13v6',
  output: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  other: 'M5 5h14v14H5z',
};

function layout(all: Block[], links: ComponentEdge[], direction: Direction) {
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: direction, nodesep: 36, ranksep: 70 }).setDefaultEdgeLabel(() => ({}));
  all.forEach((c) => graph.setNode(c.id, { width: WIDTH, height: HEIGHT }));
  links.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  return new Map(all.map((c) => {
    const { x, y } = graph.node(c.id);
    return [c.id, { x: x! - WIDTH / 2, y: y! - HEIGHT / 2 }];
  }));
}

const lineHint = (link: ComponentEdge) => LINES[link.data ? 'data' : 'config'].hint(link.source, link.target);

/** The graph of one set of components and lines: the page makes a new one when they change, and the view fits again. */
@Component({
  selector: 'app-graph',
  imports: [MatButtonModule, MatButtonToggleModule, FFlowModule, TipFor],
  // Nothing can be moved or deleted by key: those keys are off and the instructions do not name them.
  providers: [provideFFlow(withA11y({
    keys: { grab: [], deleteSelected: [] },
    messages: {
      flow: 'Pipeline',
      instructions: 'Arrows move between blocks and lines. Enter opens a block or a line. Where the files can be changed, C '
        + 'connects from a block: arrows choose the target, Enter connects, Escape cancels. Plus, minus and 0 zoom.',
    },
  }))],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'graph', '[class.wirable]': '!!wiring()', '(keydown)': 'keydown($event)', '(keyup)': 'keyup($event)' },
  template: `
    <f-flow fDraggable aria-label="Pipeline" (fCreateConnection)="drawn($event)" (fFullRendered)="fit(false)" (focusout)="tips.close()">
      <f-background><f-circle-pattern /></f-background>
      <f-canvas fZoom [fZoomMinimum]="0.1" [fZoomMaximum]="2">
        <f-connection-for-create fType="bezier" />
        <ng-container ngProjectAs="[fConnections]">
          @for (link of links(); track link.id) {
            <f-connection class="line" [class.config]="!link.data" [attr.data-line]="link.id" [attr.aria-label]="rates().has(link.id) ? lineHint(link) + ' ' + rates().get(link.id) : lineHint(link)"
              [fConnectionId]="link.id" [fSourceId]="'out:' + link.source" [fTargetId]="'in:' + link.target"
              fBehavior="fixed" fType="bezier" [fReassignDisabled]="true"
              (pointerenter)="hoverLine($event, link)" (pointerleave)="leave($event)" (click)="clickLine($event, link)">
              @if (rates().get(link.id); as passed) { <span fConnectionContent class="line-rate">{{ passed }}</span> }
            </f-connection>
          }
        </ng-container>

        <ng-container ngProjectAs="[fNodes]">
          @for (tile of tiles(); track tile.id) {
            <div fNode class="card kind-{{ tile.kind }}" [attr.data-node]="tile.id" [attr.aria-label]="tile.id"
              [fNodeId]="tile.id" [fNodePosition]="tile.point" [fNodeDraggingDisabled]="true"
              (click)="click($event, tile.id)" (pointerenter)="hoverTile($event, tile.tip)" (pointerleave)="leave($event)">
              <span fConnector fConnectorType="target" [fConnectorId]="'in:' + tile.id" [fConnectorDisabled]="!wiring()"
                [fConnectorConnectableSide]="direction() === 'TB' ? 'top' : 'left'" class="port {{ direction() === 'TB' ? 'top' : 'left' }}"></span>
              <div class="head">
                <span class="badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons[tile.kind]" /></svg></span>
                <div class="names">
                  <span class="type">{{ tile.title }}</span>
                  <strong>{{ tile.label }}</strong>
                </div>
                <!-- For a tap; the keyboard gets the same tooltip on the tile itself, so the mark is no tab stop. -->
                <button type="button" class="hint" tabindex="-1" [appTip]="tile.tip" [attr.aria-label]="'Hint: ' + tile.id">?</button>
              </div>
              <div class="foot">
                @if (tile.count) { <span class="chip">{{ tile.count }}</span> }
                @if (tile.rate !== undefined) { <span class="rate">{{ tile.rate.toFixed(1) }}/s</span> }
                @if (tile.nowhere) {
                  <span class="status warn">{{ nowhereLabel }}</span>
                } @else if (tile.health) {
                  <span class="status {{ tile.health }}">{{ tile.health }}</span>
                }
              </div>
              <span fConnector fConnectorType="source" [fConnectorId]="'out:' + tile.id" [fConnectorDisabled]="!tile.targets.length"
                [fCanBeConnectedTo]="tile.targets"
                [fConnectorConnectableSide]="direction() === 'TB' ? 'bottom' : 'right'" class="port {{ direction() === 'TB' ? 'bottom' : 'right' }}"></span>
            </div>
          }
        </ng-container>
      </f-canvas>
      <f-minimap />
    </f-flow>

    <!-- The library's markers go in through innerHTML with a style attribute, which the CSP blocks: an own one. -->
    <svg class="defs" width="0" height="0" aria-hidden="true">
      <marker id="arrow" viewBox="0 0 6 6" markerWidth="6" markerHeight="6" refX="5.5" refY="3" orient="auto">
        <path d="M0,0 L6,3 0,6Z" />
      </marker>
    </svg>
    <div class="toolbar">
      @if (wiring()) {
        <button mat-flat-button type="button" class="add-component" [appTip]="addBlock.hint('')" (click)="add.emit()">
          {{ addBlock.label }}</button>
      }
      <mat-button-toggle-group aria-label="Direction" hideSingleSelectionIndicator [value]="direction()"
        (change)="turn($event.value)">
        <mat-button-toggle value="TB">Top to bottom</mat-button-toggle>
        <mat-button-toggle value="LR">Left to right</mat-button-toggle>
      </mat-button-toggle-group>
      <button mat-button type="button" class="zoom-out" aria-label="Zoom out" (click)="zoom()?.zoomOut()">−</button>
      <button mat-button type="button" class="zoom-in" aria-label="Zoom in" (click)="zoom()?.zoomIn()">+</button>
      <button mat-button type="button" class="fit" (click)="fit(true)">Fit view</button>
    </div>
    <details class="legend" open>
      <summary>Legend</summary>
      @for (kind of kinds; track kind[0]) {
        <div class="kind kind-{{ kind[0] }}"><span class="badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons[kind[0]]" /></svg></span>{{ kind[1] }}</div>
      }
      @for (line of lineKinds; track line[0]) {
        <div class="line-kind">
          <i [class.config]="line[0] === 'config'"></i>{{ line[1].label }}
          <button type="button" class="hint" [appTip]="line[1].legend" [attr.aria-label]="'Hint: ' + line[1].label">?</button>
        </div>
      }
      @if (wiring()) {
        <div class="line-kind wiring">Connect<button type="button" class="hint" [appTip]="wiringHint" aria-label="Hint: Connect">?</button></div>
      }
    </details>
  `,
})
export class Graph {
  readonly components = input.required<Block[]>();
  readonly links = input.required<ComponentEdge[]>();
  /** The ids of the blocks whose log lines reach no output. */
  readonly nowhere = input.required<ReadonlySet<string>>();
  readonly direction = model.required<Direction>();
  /** Absent: nothing can be changed. */
  readonly wiring = input<Wiring | undefined>(undefined);
  readonly opened = output<string>();
  readonly add = output<void>();
  readonly connected = output<{ from: string; to: string }>();
  readonly line = output<ComponentEdge>();

  protected readonly tips = inject(Tooltips);
  private readonly data = inject(Data);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild(FCanvasComponent);
  protected readonly zoom = viewChild(FZoomDirective);
  protected readonly kinds = Object.entries(KINDS);
  protected readonly lineKinds = Object.entries(LINES);
  protected readonly icons = ICONS;
  protected readonly addBlock = BUTTONS.addBlock;
  protected readonly wiringHint = INPUTS.ports;
  protected readonly nowhereLabel = NOWHERE.label;
  protected readonly lineHint = lineHint;

  private readonly stream = signal<StreamRate[]>([]);
  protected readonly rates = computed(() => lineRates(this.links(), this.stream()));

  // Only the direction makes another layout: the components and the lines stay the same for the life of the graph.
  private readonly places = computed(() => {
    const direction = this.direction();
    return untracked(() => layout(this.components(), this.links(), direction));
  });

  protected readonly tiles = computed(() => {
    const places = this.places();
    const health = this.data.health();
    const { before, now } = this.data.samples();
    const nowhere = this.nowhere();
    const wiring = this.wiring();
    return this.components().map((c) => {
      const block = createComponent(c);
      const counters = now?.counters[c.id];
      const tip: Tip = {
        title: `${block.title} · ${c.label}`,
        lines: [c.name, block.hint, ...(nowhere.has(c.id) ? [NOWHERE.hint] : []), `${c.file}, line ${c.line}`],
        counters: (Object.keys(LABELS) as Counter[]).filter((k) => counters?.[k] !== undefined)
          .map((k) => [LABELS[k], counters![k]!.toLocaleString('en-US')]),
      };
      return {
        id: c.id, label: c.label, point: places.get(c.id)!, kind: block.kind, title: block.title, count: block.count(),
        rate: rate(c.id, before, now), health: health[c.id], nowhere: nowhere.has(c.id), tip,
        targets: this.components().filter((o) => wiring?.matches(c.id, o.id)).map((o) => `in:${o.id}`),
      };
    });
  });

  protected turn(direction: Direction) {
    this.tips.close();
    this.direction.set(direction);
    // The lines follow the new places in the next frames.
    setTimeout(() => this.fit(true), 50);
  }

  protected fit(animated: boolean) {
    this.canvas()?.fitToScreen(PointExtensions.initialize(60, 60), animated);
  }

  protected hoverTile(event: PointerEvent, tip: Tip) {
    if (event.pointerType === 'mouse') this.tips.show(event.currentTarget as Element, tip);
  }

  protected hoverLine(event: PointerEvent, link: ComponentEdge) {
    if (event.pointerType === 'mouse') this.tips.show({ x: event.clientX, y: event.clientY }, { lines: [lineHint(link)] });
  }

  protected leave(event: PointerEvent) {
    if (event.pointerType === 'mouse') this.tips.close();
  }

  private pressed = { x: 0, y: 0 };

  constructor() {
    // In the capture phase: the library keeps the start of a touch away from the cards.
    this.element.addEventListener('pointerdown', ({ clientX, clientY }: PointerEvent) => {
      this.pressed = { x: clientX, y: clientY };
    }, true);
    // The stream of the rates runs while the graph is on the page.
    effect((onCleanup) => {
      const stop = new AbortController();
      onCleanup(() => stop.abort());
      untracked(() => this.follow(stop.signal));
    });
  }

  /** Without Alloy the lines have no rates; the stream is tried again. */
  private async follow(signal: AbortSignal) {
    while (!signal.aborted) {
      try {
        const response = await fetch(`../api/v0/web/graph?window=${WINDOW}`, { signal });
        if (response.ok && response.body) {
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            const { messages, rest } = split(buffer + value);
            buffer = rest;
            // Every message is the whole picture of one window.
            if (messages.length) this.stream.set(JSON.parse(messages[messages.length - 1]));
          }
        }
      } catch {
        // Cut, refused or not JSON: the same as no data.
      }
      if (signal.aborted) return;
      this.stream.set([]);
      await new Promise((resolve) => setTimeout(resolve, PAUSE));
    }
  }

  /** A drag that starts on a tile moves the view and ends with a click: that one does not open the tile. */
  protected click(event: MouseEvent, id: string) {
    if (!this.dragged(event)) this.open(id);
  }

  protected clickLine(event: MouseEvent, link: ComponentEdge) {
    if (!this.dragged(event)) this.openLine(link);
  }

  private dragged({ clientX, clientY }: MouseEvent) {
    return Math.hypot(clientX - this.pressed.x, clientY - this.pressed.y) > 5;
  }

  private openLine(link: ComponentEdge) {
    this.tips.close();
    this.line.emit(link);
  }

  /** A line drawn from a port, by the pointer or the keys; dropped beside the ports it has no target. */
  protected drawn({ sourceId, targetId }: { sourceId: string; targetId?: string }) {
    if (!targetId) return;
    this.tips.close();
    this.connected.emit({ from: sourceId.slice('out:'.length), to: targetId.slice('in:'.length) });
  }

  private open(id: string) {
    this.tips.close();
    this.opened.emit(id);
  }

  /** The library keeps the DOM focus on `f-flow` and names the active item in `aria-activedescendant`. */
  private active(event: KeyboardEvent) {
    const flow = event.target as Element;
    if (flow.tagName !== 'F-FLOW') return {};
    const id = flow.getAttribute('aria-activedescendant');
    const element = id ? this.element.querySelector(`[id="${CSS.escape(id)}"]`) : null;
    return {
      element,
      link: this.links().find((l) => l.id === element?.getAttribute('data-line')),
      tile: this.tiles().find((t) => t.id === element?.getAttribute('data-node')),
    };
  }

  private showActive(event: KeyboardEvent) {
    const { element, link, tile } = this.active(event);
    if (link) this.tips.show(element!.querySelector('[f-connection-path]') ?? element!, { lines: [lineHint(link)] });
    else if (tile) this.tips.show(element!, tile.tip);
  }

  /** The arrows move the active item: show its tooltip, as for a focus. */
  protected keyup(event: KeyboardEvent) {
    if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') this.showActive(event);
  }

  protected keydown(event: KeyboardEvent) {
    // A zoom key moves the view.
    if (['+', '=', '-', '_', '0'].includes(event.key)) this.tips.close();
    // While a connection is drawn, the library takes Enter for itself.
    if (event.key !== 'Enter' || event.defaultPrevented) return;
    const { link, tile } = this.active(event);
    if (tile) this.open(tile.id);
    else if (link) this.openLine(link);
  }
}
