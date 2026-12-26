// ../../src/app.ts with the default nodes and connectors of the library: only the template and the layout differ.
import dagre from '@dagrejs/dagre';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, viewChild } from '@angular/core';
import type { ElementRef, WritableSignal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { FCanvasComponent, FFlowModule, PointExtensions, provideFFlow, withA11y } from '@foblex/flow';
import type { FCreateConnectionEvent } from '@foblex/flow';
import type { PipelineData } from '../../../../../../ui/src/model/api.ts';
import { createComponent } from '../../../../../../ui/src/model/component.ts';
import { LINES } from '../../../../../../ui/src/model/controls.ts';
import { componentEdges, components } from '../../../../../../ui/src/model/graph.ts';
import type { Component as Block, ComponentEdge } from '../../../../../../ui/src/model/graph.ts';
import { Wiring } from '../../../../../../ui/src/model/wiring.ts';
import { Tooltips } from '../../src/tooltip.ts';

// --ff-node-width and --ff-node-min-height of the default theme.
const WIDTH = 120;
const HEIGHT = 56;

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

function layout(all: Block[], links: ComponentEdge[], heights?: Map<string, number>) {
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 90 }).setDefaultEdgeLabel(() => ({}));
  const height = (id: string) => heights?.get(id) ?? HEIGHT;
  all.forEach((c) => graph.setNode(c.id, { width: WIDTH, height: height(c.id) }));
  links.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  return all.map((c) => {
    const { x, y } = graph.node(c.id);
    return { x: x! - WIDTH / 2, y: y! - height(c.id) / 2 };
  });
}

const hint = (link: ComponentEdge) => LINES[link.data ? 'data' : 'config'].hint(link.source, link.target);

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, FFlowModule],
  providers: [provideFFlow(withA11y({ messages: { flow: 'Pipeline' } }))],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="log" aria-live="polite">{{ log() }}</p>
    <div #graph class="graph" (keydown)="keydown($event)" (keyup)="keyup($event)" (focusout)="tips.close()">
      @if (nodes(); as nodes) {
        <f-flow fDraggable aria-label="Pipeline" (fFullRendered)="arrange()" (fCreateConnection)="connect($event)">
          <f-canvas fZoom [fZoomMinimum]="0.1">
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
                <div fNode [attr.data-node]="node.id" [attr.aria-label]="node.id" [fNodeId]="node.id"
                  [fNodePosition]="node.point" [fNodeDraggingDisabled]="true"
                  (click)="open(node.data())" (pointerenter)="hoverTile($event, node.data())" (pointerleave)="tips.close()">
                  <span fConnector fConnectorType="target" [fConnectorId]="'in:' + node.id" fConnectorConnectableSide="left"
                    class="port in left"></span>
                  <strong>{{ node.data().title }}</strong>
                  <span>{{ node.data().block.label }}</span>
                  <span>{{ node.data().count }}</span>
                  <span class="rate">lines: {{ node.data().lines }}</span>
                  @if (node.data().health !== 'none') { <span>{{ node.data().health }}</span> }
                  @if (node.data().nowhere) { <span>sends nowhere</span> }
                  <span fConnector fConnectorType="source" [fConnectorId]="'out:' + node.id" fConnectorConnectableSide="right"
                    [fCanBeConnectedTo]="node.targets" class="port out right"></span>
                </div>
              }
            </ng-container>
          </f-canvas>
        </f-flow>

        <div class="legend">
          <div class="line-kind"><i></i>{{ lineKinds.data.label }}</div>
          <div class="line-kind"><i class="config"></i>{{ lineKinds.config.label }}</div>
          <button mat-button type="button" (click)="fit(true)">Fit view</button>
        </div>
      }
    </div>
  `,
})
export class App {
  protected readonly tips = inject(Tooltips);
  private readonly graph = viewChild.required<ElementRef<HTMLElement>>('graph');
  protected readonly lineKinds = LINES;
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
    const places = layout(all, links);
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

  /** The height of a default node follows its text: lay out again with the rendered heights, then fit. */
  protected arrange() {
    const rendered = this.graph().nativeElement.querySelectorAll<HTMLElement>('[data-node]');
    const heights = new Map([...rendered].map((e) => [e.dataset['node']!, e.offsetHeight]));
    const places = layout(this.blocks, this.links(), heights);
    this.nodes.update((nodes) => nodes?.map((n) => ({ ...n, point: places[this.blocks.findIndex((b) => b.id === n.id)] })));
    requestAnimationFrame(() => this.fit(false));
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
