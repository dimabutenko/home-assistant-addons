// Spike of task 39: the component graph with ngx-vflow over the dagre layout, on the model of the React page.
import dagre from '@dagrejs/dagre';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import type { ElementRef } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { createEdge, createNodes, provideVflow, Vflow, withAccessibility } from 'ngx-vflow';
import type { ConnectionSettings, Edge, NodeWithDefaults, StaticNode } from 'ngx-vflow';
import type { PipelineData } from '../../../../ui/src/model/api.ts';
import { createComponent } from '../../../../ui/src/model/component.ts';
import { LINES } from '../../../../ui/src/model/controls.ts';
import { componentEdges, components } from '../../../../ui/src/model/graph.ts';
import type { Component as Block, ComponentEdge } from '../../../../ui/src/model/graph.ts';
import { KINDS } from '../../../../ui/src/model/kinds.ts';
import { Wiring } from '../../../../ui/src/model/wiring.ts';
import { Tooltips } from './tooltip.ts';

const WIDTH = 250;
const HEIGHT = 64;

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

function layout(all: Block[], links: ComponentEdge[]) {
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 90 }).setDefaultEdgeLabel(() => ({}));
  all.forEach((c) => graph.setNode(c.id, { width: WIDTH, height: HEIGHT }));
  links.forEach((e) => graph.setEdge(e.source, e.target));
  dagre.layout(graph);
  return all.map((c) => {
    const { x, y } = graph.node(c.id);
    return { x: x! - WIDTH / 2, y: y! - HEIGHT / 2 };
  });
}

const toEdge = (link: ComponentEdge): Edge<ComponentEdge> =>
  createEdge({ id: link.id, source: link.source, target: link.target, data: link });

const hint = (link: ComponentEdge) => LINES[link.data ? 'data' : 'config'].hint(link.source, link.target);

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, Vflow],
  providers: [
    provideVflow(withAccessibility({
      flowLabel: 'Pipeline',
      nodeLabel: (node) => node.id,
      edgeLabel: ({ edge }) => hint((edge as Edge<ComponentEdge>).data!()),
    })),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="log" aria-live="polite">{{ log() }}</p>
    <div #graph class="graph" (focusin)="focused($event)" (focusout)="tips.close()">
      @if (nodes(); as nodes) {
        <vflow #flow [nodes]="nodes" [edges]="edges()" [minZoom]="0.1" [nodesDraggable]="false" [connection]="connection"
          (connect)="connect($event.source, $event.target)" (initialized)="flow.fitView({ padding: 0.15 })">
          <div *vNode="let ctx of nodes" class="tile kind-{{ ctx.data().kind }} health-{{ ctx.data().health }}"
            (click)="open(ctx.data())" (pointerenter)="hoverTile($event, ctx.data())" (pointerleave)="tips.close()">
            <span vHandle handleType="target" position="left" class="port"></span>
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /></svg>
            <div class="names">
              <strong>{{ ctx.data().title }}</strong>
              <span>{{ ctx.data().block.label }}</span>
              @if (ctx.data().nowhere) { <span class="nowhere">sends nowhere</span> }
            </div>
            <i class="rate">{{ ctx.data().lines }}</i>
            <em class="count">{{ ctx.data().count }}</em>
            <span vHandle handleType="source" position="right" class="port"></span>
          </div>

          <svg:g *vEdge="let ctx" class="line" [class.config]="!ctx.data().data"
            (pointerenter)="hoverLine($event, ctx.data())" (pointerleave)="tips.close()" (click)="pick(ctx.data())">
            <svg:path [attr.d]="ctx.path()" />
          </svg:g>

          <div vPanel="bottom-left" class="legend">
            @for (kind of kinds; track kind[0]) { <span class="kind-{{ kind[0] }}">{{ kind[1] }}</span> }
            <div class="line-kind"><i></i>{{ lineKinds.data.label }}</div>
            <div class="line-kind"><i class="config"></i>{{ lineKinds.config.label }}</div>
            <button mat-button type="button" (click)="flow.fitView({ padding: 0.15, duration: 200 })">Fit view</button>
          </div>
        </vflow>
      }
    </div>
  `,
})
export class App {
  protected readonly tips = inject(Tooltips);
  private readonly graph = viewChild.required<ElementRef<HTMLElement>>('graph');
  protected readonly kinds = Object.entries(KINDS);
  protected readonly lineKinds = LINES;
  protected readonly log = signal('');
  protected readonly nodes = signal<NodeWithDefaults<TileData>[] | undefined>(undefined);
  private readonly links = signal<ComponentEdge[]>([]);
  protected readonly edges = computed(() => this.links().map(toEdge));
  private wiring?: Wiring;

  protected readonly connection: ConnectionSettings = {
    validator: ({ source, target }) => !!this.wiring?.matches(source.node.id, target.node.id),
  };

  constructor() {
    void this.load();
    // Counters change without a new layout, a new node or a lost focus.
    const timer = setInterval(() => this.nodes()?.forEach((n) => n.data!.update((d) => ({ ...d, lines: d.lines + 1 }))), 5000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    // The library stops the keydown of its wrappers, so the keys are read on the way down.
    afterNextRender(() => this.graph().nativeElement.addEventListener('keydown', (event) => this.keydown(event), true));
  }

  private async load() {
    const pipeline: PipelineData = await (await fetch('api/pipeline')).json();
    const list: { localID: string; health: { state: string } }[] = await fetch('../api/v0/web/components')
      .then((r) => (r.ok ? r.json() : []));
    const health = new Map(list.map((c) => [c.localID, c.health.state]));
    const all = components(pipeline);
    const links = componentEdges(all);
    const places = layout(all, links);
    this.wiring = new Wiring(pipeline.files);
    const nowhere = this.wiring.sendsNowhere();
    this.links.set(links);
    this.nodes.set(createNodes(all.map((c, i): StaticNode<TileData> => {
      const block = createComponent(c);
      return {
        id: c.id,
        point: places[i],
        data: {
          block: c, kind: block.kind, title: block.title, count: block.count(),
          health: health.get(c.id) ?? 'none', nowhere: nowhere.has(c.id), lines: 0,
        },
      };
    })));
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

  /** The library puts the focus on its own wrappers, outside the templates. */
  private target(event: Event) {
    const element = event.target as Element;
    const edge = element.getAttribute('data-v-edge');
    const node = element.getAttribute('data-v-node');
    return {
      element,
      link: this.links().find((l) => l.id === edge),
      tile: this.nodes()?.find((n) => n.id === node)?.data!(),
    };
  }

  protected focused(event: Event) {
    const { element, link, tile } = this.target(event);
    if (!element.matches(':focus-visible')) return;
    if (link) this.tips.show(element.querySelector('path:not([data-v-interactive-edge])') ?? element, { title: hint(link), lines: [] });
    else if (tile) this.tips.show(element, this.tileTip(tile));
  }

  private keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') this.tips.close();
    if (event.key !== 'Enter') return;
    const { link, tile } = this.target(event);
    if (!link && !tile) return;
    // The library leaves a handled key alone: no selection on Enter.
    event.preventDefault();
    if (link) this.pick(link);
    else this.open(tile!);
  }

  protected connect(from: string, to: string) {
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
