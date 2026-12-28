// View A of the debugger on @foblex/flow: the stages as cards in a chain, an open match a frame around its own. The places
// and the texts are computed in model/debug-flow.ts.
import {
  ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { FCanvasComponent, FFlowModule, FZoomDirective, PointExtensions, provideFFlow } from '@foblex/flow';
import { reveal } from './model/debug-flow.ts';
import type { Box, Link, Said } from './model/debug-flow.ts';

export interface FlowCard extends Said {
  number: string;
  title: string;
  comment: string;
  group: string;
  /** A match with inner stages: whether it is shown as a frame. */
  open?: boolean;
  /** The current line did not enter it. */
  faded: boolean;
  /** The breakpoint is on it. */
  breakpoint?: boolean;
  /** Only shows: the output, and the frame of a rules component. It cannot be the current card. */
  fixed?: boolean;
}

/** Where the chain begins in a new view. */
const START = 16;

@Component({
  selector: 'app-debug-flow',
  imports: [MatButtonModule, FFlowModule],
  providers: [provideFFlow()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'debug-flow' },
  template: `
    <f-flow fDraggable aria-label="Stages" (fFullRendered)="ready.set(true)">
      <f-background><f-circle-pattern /></f-background>
      <f-canvas fZoom [position]="position()" [fZoomMinimum]="0.1" [fZoomMaximum]="2">
        <ng-container ngProjectAs="[fConnections]">
          @for (link of links(); track link.source + ' ' + link.target) {
            <f-connection class="step-line" [class.reached]="link.reached" [fSourceId]="'out:' + link.source"
              [fTargetId]="'in:' + link.target" fBehavior="fixed" fType="straight" [fReassignDisabled]="true"
              [fSelectionDisabled]="true" />
          }
        </ng-container>

        <ng-container ngProjectAs="[fGroups]">
          @for (tile of frames(); track tile.id) {
            <div fGroup class="flow-frame" [class.current]="tile.id === current()" [class.faded]="tile.card.faded"
              [class.rules]="tile.card.fixed && tile.card.group !== 'block'"
              [class.block]="tile.card.group === 'block'"
              [fGroupId]="tile.id" [fGroupPosition]="tile.point" [fGroupSize]="tile.size" [fGroupDraggingDisabled]="true"
              [fGroupSelectionDisabled]="true" [attr.data-node]="tile.id" [attr.tabindex]="tile.card.fixed ? null : 0"
              [attr.role]="tile.card.fixed ? 'group' : 'button'" [attr.aria-label]="tile.label"
              [attr.aria-current]="tile.id === current()" (click)="click($event, tile)" (keydown.enter)="enter($event, tile)">
              <span fConnector fConnectorType="target" [fConnectorId]="'in:' + tile.id" [fConnectorDisabled]="true"
                [fConnectorConnectableSide]="vertical() ? 'top' : 'left'" class="port {{ vertical() ? 'top' : 'left' }}"></span>
              <div class="head">
                @if (tile.card.fixed) {
                  <strong>{{ tile.card.title }}</strong>
                } @else {
                  <button type="button" class="arrow" aria-expanded="true" [attr.aria-label]="'Inner stages of ' + tile.id"
                    (click)="arrow($event, tile.id, true)">▾</button>
                  <strong>{{ tile.card.number }} · {{ tile.card.title }}</strong>
                }
                @if (tile.card.breakpoint) { <span class="bp">breakpoint</span> }
                <span class="comment">{{ tile.card.comment }}</span>
              </div>
              <span class="mark status-{{ tile.card.mark }}">{{ tile.card.text }}</span>
              <span fConnector fConnectorType="source" [fConnectorId]="'out:' + tile.id" [fConnectorDisabled]="true"
                [fConnectorConnectableSide]="vertical() ? 'bottom' : 'right'" class="port {{ vertical() ? 'bottom' : 'right' }}"></span>
            </div>
          }
        </ng-container>

        <ng-container ngProjectAs="[fNodes]">
          @for (tile of tiles(); track tile.id) {
            <div fNode class="flow-card group-{{ tile.card.group }}" [class.current]="tile.id === current()"
              [class.faded]="tile.card.faded" [class.end]="tile.card.fixed" [fNodeId]="tile.id" [fNodePosition]="tile.point"
              [fNodeSize]="tile.size" [fNodeDraggingDisabled]="true" [fNodeSelectionDisabled]="true" [attr.data-node]="tile.id"
              [attr.tabindex]="tile.card.fixed ? null : 0" [attr.role]="tile.card.fixed ? 'group' : 'button'"
              [attr.aria-label]="tile.label" [attr.aria-current]="tile.id === current()" (click)="click($event, tile)"
              (keydown.enter)="enter($event, tile)">
              <span fConnector fConnectorType="target" [fConnectorId]="'in:' + tile.id" [fConnectorDisabled]="true"
                [fConnectorConnectableSide]="vertical() ? 'top' : 'left'" class="port {{ vertical() ? 'top' : 'left' }}"></span>
              <div class="head">
                @if (tile.card.open === false) {
                  <button type="button" class="arrow" aria-expanded="false" [attr.aria-label]="'Inner stages of ' + tile.id"
                    (click)="arrow($event, tile.id, false)">▸</button>
                }
                @if (tile.card.number) { <small>{{ tile.card.number }}</small> }
                <strong>{{ tile.card.title }}</strong>
                @if (tile.card.breakpoint) { <span class="bp">breakpoint</span> }
              </div>
              <div class="comment">{{ tile.card.comment }}</div>
              <span class="mark status-{{ tile.card.mark }}">{{ tile.card.text }}</span>
              <span fConnector fConnectorType="source" [fConnectorId]="'out:' + tile.id" [fConnectorDisabled]="true"
                [fConnectorConnectableSide]="vertical() ? 'bottom' : 'right'" class="port {{ vertical() ? 'bottom' : 'right' }}"></span>
            </div>
          }
        </ng-container>
      </f-canvas>
      <f-minimap />
    </f-flow>

    <!-- The library's markers go in through innerHTML with a style attribute, which the CSP blocks: own ones. -->
    <svg class="defs" width="0" height="0" aria-hidden="true">
      <!-- In pixels: an arrow does not grow with the highlighted line. -->
      @for (id of ['step-arrow', 'step-arrow-reached']; track id) {
        <marker [id]="id" viewBox="0 0 6 6" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" refX="5.5" refY="3"
          orient="auto">
          <path d="M0,0 L6,3 0,6Z" />
        </marker>
      }
    </svg>
    <div class="zoom">
      <button mat-stroked-button type="button" class="zoom-out" aria-label="Zoom out" (click)="zoom()?.zoomOut()">−</button>
      <button mat-stroked-button type="button" class="zoom-in" aria-label="Zoom in" (click)="zoom()?.zoomIn()">+</button>
      <button mat-stroked-button type="button" class="fit" (click)="fit()">Fit view</button>
    </div>
  `,
})
export class DebugFlow {
  readonly boxes = input.required<Box[]>();
  readonly links = input.required<(Link & { reached: boolean })[]>();
  readonly cards = input.required<ReadonlyMap<string, FlowCard>>();
  readonly current = input.required<string>();
  readonly vertical = input.required<boolean>();
  readonly picked = output<string>();
  readonly toggled = output<{ path: string; open: boolean }>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild(FCanvasComponent);
  protected readonly zoom = viewChild(FZoomDirective);
  protected readonly ready = signal(false);
  protected readonly position = signal(PointExtensions.initialize());

  private readonly all = computed(() => {
    const cards = this.cards();
    return this.boxes().map(({ id, x, y, width, height, frame }) => {
      const card = cards.get(id)!;
      return {
        id, frame, card, point: PointExtensions.initialize(x, y), size: { width, height },
        label: [card.number, card.title, card.breakpoint ? 'breakpoint' : '', card.comment, card.text].filter(Boolean).join(', '),
      };
    });
  });
  protected readonly frames = computed(() => this.all().filter((t) => t.frame));
  protected readonly tiles = computed(() => this.all().filter((t) => !t.frame));

  /** Changes only when the view may have to move: not with every answer of a recording. */
  private readonly place = computed(() => {
    const box = this.boxes().find((b) => b.id === this.current());
    return box && [this.vertical(), box.id, box.x, box.y, box.width, box.height].join(' ');
  });
  /** The direction of the chain the view was placed for. */
  private placed: boolean | undefined;
  private pressed = { x: 0, y: 0 };

  constructor() {
    effect(() => {
      this.place();
      if (this.ready()) untracked(() => this.follow());
    });
    // In the capture phase: the library keeps the start of a touch away from the cards.
    this.element.addEventListener('pointerdown', ({ clientX, clientY }: PointerEvent) => {
      this.pressed = { x: clientX, y: clientY };
    }, true);
  }

  /** At full size: a new view starts at the input, and it moves only when the current card is outside of it. */
  private follow() {
    const canvas = this.canvas();
    const flow = this.element.querySelector('f-flow');
    const box = this.boxes().find((b) => b.id === this.current());
    if (!canvas || !flow || !box) return;
    const { clientWidth: width, clientHeight: height } = flow;
    const vertical = this.vertical();
    const fresh = this.placed !== vertical;
    const { position, scaledPosition } = canvas.transform;
    const at = fresh
      ? PointExtensions.initialize(vertical ? width / 2 : START, vertical ? START : height / 2)
      : PointExtensions.sum(position, scaledPosition);
    const scale = fresh ? 1 : canvas.getScale();
    const x = reveal(at.x + box.x * scale, box.width * scale, width);
    const y = reveal(at.y + box.y * scale, box.height * scale, height);
    this.placed = vertical;
    if (fresh || x || y) this.position.set(PointExtensions.initialize(at.x + x, at.y + y));
  }

  protected fit() {
    this.canvas()?.fitToScreen(PointExtensions.initialize(40, 40), true, true, 1);
  }

  /** A drag that starts on a card moves the view and ends with a click: that one does not pick the card. */
  protected click({ clientX, clientY }: MouseEvent, { id, card }: { id: string; card: FlowCard }) {
    if (!card.fixed && Math.hypot(clientX - this.pressed.x, clientY - this.pressed.y) <= 5) this.picked.emit(id);
  }

  protected enter(event: Event, { id, card }: { id: string; card: FlowCard }) {
    // Not for Enter on the arrow inside, which is a button of its own.
    if (event.target !== event.currentTarget || card.fixed) return;
    event.preventDefault();
    this.picked.emit(id);
  }

  protected arrow(event: Event, path: string, open: boolean) {
    event.stopPropagation();
    this.toggled.emit({ path, open });
  }
}
