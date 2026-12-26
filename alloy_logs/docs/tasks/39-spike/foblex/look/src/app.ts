// The look of the library's examples (AI model builder, marketing automation) on ../../src/app.ts, with a direction switch.
import dagre from '@dagrejs/dagre';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, viewChild } from '@angular/core';
import type { ElementRef, WritableSignal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { FCanvasComponent, FFlowModule, FZoomDirective, PointExtensions, provideFFlow, withA11y } from '@foblex/flow';
import type { FCreateConnectionEvent } from '@foblex/flow';
import type { PipelineData } from '../../../../../../ui/src/model/api.ts';
import { createComponent } from '../../../../../../ui/src/model/component.ts';
import { LINES } from '../../../../../../ui/src/model/controls.ts';
import { KINDS } from '../../../../../../ui/src/model/kinds.ts';
import { componentEdges, components } from '../../../../../../ui/src/model/graph.ts';
import type { Component as Block, ComponentEdge } from '../../../../../../ui/src/model/graph.ts';
import { Wiring } from '../../../../../../ui/src/model/wiring.ts';
import { Tooltips } from '../../src/tooltip.ts';

// The fixed size of a node, the one of the AI model builder example.
const WIDTH = 224;
const HEIGHT = 84;

type Direction = 'TB' | 'LR';

/** Own drawings: the page's CSP forbids an icon font from outside. */
const ICONS: Record<string, string> = {
  rules: 'M4 6h16M7 12h10M10 18h4',
  source: 'M12 3v12m-5-5 5 5 5-5M5 20h14',
  processing: 'M4 8h16M4 16h16M9 5v6M15 13v6',
  output: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  other: 'M5 5h14v14H5z',
};

interface TileData {
  block: Block;
  kind: string;
  title: string;
  count: string;
  health: string;
  nowhere: boolean;
  /** Made up: the spike has no Alloy. */
  lines: number;
}

interface Tile {
  id: string;
  point: { x: number; y: number };
  /** The target connectors a drag from this tile may end on. */
  targets: string[];
  data: WritableSignal<TileData>;
}

function layout(all: Block[], links: ComponentEdge[], direction: Direction) {
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: direction, nodesep: 36, ranksep: 70 }).setDefaultEdgeLabel(() => ({}));
  all.forEach((c) => graph.setNode(c.id, { width: WIDTH, height: HEIGHT }));
  links.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  return all.map((c) => {
    const { x, y } = graph.node(c.id);
    return { x: x! - WIDTH / 2, y: y! - HEIGHT / 2 };
  });
}

const hint = (link: ComponentEdge) => LINES[link.data ? 'data' : 'config'].hint(link.source, link.target);

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatButtonToggleModule, FFlowModule],
  providers: [provideFFlow(withA11y({ messages: { flow: 'Pipeline' } }))],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="log" aria-live="polite">{{ log() }}</p>
    <div #graph class="graph" (keydown)="keydown($event)" (keyup)="keyup($event)" (focusout)="tips.close()">
      @if (nodes(); as nodes) {
        <f-flow fDraggable aria-label="Pipeline" (fFullRendered)="fit(false)" (fCreateConnection)="connect($event)">
          <f-background><f-circle-pattern /></f-background>
          <f-canvas fZoom [fZoomMinimum]="0.1" [fZoomMaximum]="2">
            <f-connection-for-create fBehavior="fixed" fType="bezier" />

            <ng-container ngProjectAs="[fConnections]">
              @for (link of links(); track link.id) {
                <f-connection class="line" [class.config]="!link.data" [attr.data-line]="link.id" [attr.aria-label]="hint(link)"
                  [fConnectionId]="link.id" [fSourceId]="'out:' + link.source" [fTargetId]="'in:' + link.target"
                  fBehavior="fixed" fType="bezier" [fReassignDisabled]="true"
                  (pointerenter)="hoverLine($event, link)" (pointerleave)="tips.close()" (click)="pick(link)" />
              }
            </ng-container>

            <ng-container ngProjectAs="[fNodes]">
              @for (node of nodes; track node.id) {
                <div fNode class="card kind-{{ node.data().kind }}" [attr.data-node]="node.id" [attr.aria-label]="node.id"
                  [fNodeId]="node.id" [fNodePosition]="node.point" [fNodeDraggingDisabled]="true"
                  (click)="open(node.data())" (pointerenter)="hoverTile($event, node.data())" (pointerleave)="tips.close()">
                  <span fConnector fConnectorType="target" [fConnectorId]="'in:' + node.id"
                    [fConnectorConnectableSide]="direction() === 'TB' ? 'top' : 'left'" class="port in {{ direction() === 'TB' ? 'top' : 'left' }}"></span>
                  <div class="head">
                    <span class="badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons[node.data().kind]" /></svg></span>
                    <div class="names">
                      <span class="type">{{ node.data().title }}</span>
                      <strong>{{ node.data().block.label }}</strong>
                    </div>
                  </div>
                  <div class="foot">
                    @if (node.data().count) { <span class="chip">{{ node.data().count }}</span> }
                    <span class="rate">lines: {{ node.data().lines }}</span>
                    @if (node.data().nowhere) {
                      <span class="status warn">sends nowhere</span>
                    } @else if (node.data().health !== 'none') {
                      <span class="status {{ node.data().health }}">{{ node.data().health }}</span>
                    }
                  </div>
                  <span fConnector fConnectorType="source" [fConnectorId]="'out:' + node.id"
                    [fConnectorConnectableSide]="direction() === 'TB' ? 'bottom' : 'right'" [fCanBeConnectedTo]="node.targets"
                    class="port out {{ direction() === 'TB' ? 'bottom' : 'right' }}"></span>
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
          <mat-button-toggle-group aria-label="Direction" hideSingleSelectionIndicator [value]="direction()"
            (change)="turn($event.value)">
            <mat-button-toggle value="TB">Top to bottom</mat-button-toggle>
            <mat-button-toggle value="LR">Left to right</mat-button-toggle>
          </mat-button-toggle-group>
          <button mat-button type="button" class="out" aria-label="Zoom out" (click)="zoom()?.zoomOut()">−</button>
          <button mat-button type="button" class="in" aria-label="Zoom in" (click)="zoom()?.zoomIn()">+</button>
          <button mat-button type="button" class="fit" (click)="fit(true)">Fit view</button>
        </div>
        <details class="legend" open>
          <summary>Legend</summary>
          @for (kind of kinds; track kind[0]) { <div class="kind kind-{{ kind[0] }}"><span class="badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons[kind[0]]" /></svg></span>{{ kind[1] }}</div> }
          <div class="line-kind"><i></i>{{ lineKinds.data.label }}</div>
          <div class="line-kind"><i class="config"></i>{{ lineKinds.config.label }}</div>
        </details>
      }
    </div>
  `,
})
export class App {
  protected readonly tips = inject(Tooltips);
  private readonly graph = viewChild.required<ElementRef<HTMLElement>>('graph');
  protected readonly kinds = Object.entries(KINDS);
  protected readonly lineKinds = LINES;
  protected readonly icons = ICONS;
  protected readonly direction = signal<Direction>('TB');
  protected readonly zoom = viewChild(FZoomDirective);
  protected readonly log = signal('');
  protected readonly nodes = signal<Tile[] | undefined>(undefined);
  protected readonly links = signal<ComponentEdge[]>([]);
  protected readonly hint = hint;
  private readonly canvas = viewChild(FCanvasComponent);
  private wiring?: Wiring;
  private blocks: Block[] = [];

  constructor() {
    void this.load();
    // Counters change without a new layout, a new node or a lost focus.
    const timer = setInterval(() => this.nodes()?.forEach((n) => n.data.update((d) => ({ ...d, lines: d.lines + 1 }))), 5000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private async load() {
    const pipeline: PipelineData = await (await fetch('api/pipeline')).json();
    const list: { localID: string; health: { state: string } }[] = await fetch('../api/v0/web/components')
      .then((r) => (r.ok ? r.json() : []));
    const health = new Map(list.map((c) => [c.localID, c.health.state]));
    const all = components(pipeline);
    const links = componentEdges(all);
    const places = layout(all, links, this.direction());
    this.blocks = all;
    this.wiring = new Wiring(pipeline.files);
    const nowhere = this.wiring.sendsNowhere();
    this.links.set(links);
    this.nodes.set(all.map((c, i): Tile => {
      const block = createComponent(c);
      const targets = all.filter((t) => this.wiring!.matches(c.id, t.id)).map((t) => `in:${t.id}`);
      return {
        id: c.id,
        point: places[i],
        // An empty list means "anything" to the library.
        targets: targets.length ? targets : ['none'],
        data: signal({
          block: c, kind: block.kind, title: block.title, count: block.count(),
          health: health.get(c.id) ?? 'none', nowhere: nowhere.has(c.id), lines: 0,
        }),
      };
    }));
  }

  protected turn(direction: Direction) {
    this.tips.close();
    this.direction.set(direction);
    const places = layout(this.blocks, this.links(), direction);
    this.nodes.update((nodes) => nodes?.map((n) => ({ ...n, point: places[this.blocks.findIndex((b) => b.id === n.id)] })));
    // The lines follow the new places in the next frames.
    setTimeout(() => this.fit(true), 50);
  }

  protected fit(animated: boolean) {
    this.canvas()?.fitToScreen(PointExtensions.initialize(60, 60), animated);
  }

  private tileTip({ block, title, lines }: TileData) {
    return {
      title: `${title} · ${block.label}`,
      lines: [block.name, createComponent(block).hint, `${block.file}, line ${block.line}`],
      counters: [['Lines (made up)', String(lines)]] as [string, string][],
    };
  }

  protected hoverTile(event: PointerEvent, data: TileData) {
    if (event.pointerType === 'mouse') this.tips.show(event.currentTarget as Element, this.tileTip(data));
  }

  protected hoverLine(event: PointerEvent, link: ComponentEdge) {
    if (event.pointerType === 'mouse') this.tips.show({ x: event.clientX, y: event.clientY }, { title: hint(link), lines: [] });
  }

  protected open(data: TileData) {
    this.tips.close();
    this.log.set(`open ${data.block.id}`);
  }

  protected pick(link: ComponentEdge) {
    this.tips.close();
    this.log.set(`line ${link.id}`);
  }

  /** The library keeps the DOM focus on `f-flow` and names the active item in `aria-activedescendant`. */
  private active() {
    const id = this.graph().nativeElement.querySelector('f-flow')?.getAttribute('aria-activedescendant');
    const element = id ? document.getElementById(id) : null;
    return {
      element,
      link: this.links().find((l) => l.id === element?.getAttribute('data-line')),
      tile: this.nodes()?.find((n) => n.id === element?.getAttribute('data-node'))?.data(),
    };
  }

  /** The arrows move the active item: show its tooltip, as for a focus. */
  protected keyup(event: KeyboardEvent) {
    if (!event.key.startsWith('Arrow') && event.key !== 'Home' && event.key !== 'End') return;
    const { element, link, tile } = this.active();
    if (link) this.tips.show(element!.querySelector('[f-connection-path]') ?? element!, { title: hint(link), lines: [] });
    else if (tile) this.tips.show(element!, this.tileTip(tile));
  }

  protected keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') this.tips.close();
    // A key the library handled (Enter while connecting) is left alone.
    if (event.key !== 'Enter' || event.defaultPrevented) return;
    const { link, tile } = this.active();
    if (link) this.pick(link);
    else if (tile) this.open(tile);
  }

  protected connect({ sourceId, targetId }: FCreateConnectionEvent) {
    // Dropped on nothing or on a target the source may not take.
    if (!targetId) return;
    const from = sourceId.slice('out:'.length);
    const to = targetId.slice('in:'.length);
    const outcome = this.wiring!.connect(from, to);
    if ('reason' in outcome) {
      this.log.set(outcome.reason);
      return;
    }
    const link: ComponentEdge = { id: `${from}>${to}:new`, source: from, target: to, data: true, attr: 'forward_to' };
    this.links.update((links) => [...links, link]);
    this.log.set(`connect ${from} -> ${to}: changes ${outcome.changes.map((c) => c.name).join(', ')}`);
  }
}
