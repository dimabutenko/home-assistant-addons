// One tooltip with rich content for tiles and lines, on the CDK overlay. matTooltip takes plain text only.
import { Overlay } from '@angular/cdk/overlay';
import type { FlexibleConnectedPositionStrategyOrigin, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { ChangeDetectionStrategy, Component, inject, Injectable, input } from '@angular/core';

export interface Tip {
  title: string;
  lines: string[];
  counters?: [string, string][];
}

@Component({
  selector: 'app-tip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'tooltip', class: 'tip' },
  template: `
    <strong>{{ tip().title }}</strong>
    @for (line of tip().lines; track $index) { <span>{{ line }}</span> }
    @if (tip().counters; as counters) {
      <dl>@for (c of counters; track c[0]) { <div><dt>{{ c[0] }}</dt><dd>{{ c[1] }}</dd></div> }</dl>
    }
  `,
})
export class TipBubble {
  readonly tip = input.required<Tip>();
}

@Injectable({ providedIn: 'root' })
export class Tooltips {
  private readonly overlay = inject(Overlay);
  private ref?: OverlayRef;

  show(origin: FlexibleConnectedPositionStrategyOrigin, tip: Tip) {
    this.close();
    const positionStrategy = this.overlay.position().flexibleConnectedTo(origin).withPush(true).withViewportMargin(8)
      .withPositions([
        { originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 6 },
        { originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -6 },
      ]);
    this.ref = this.overlay.create({ positionStrategy });
    this.ref.attach(new ComponentPortal(TipBubble)).setInput('tip', tip);
  }

  close() {
    this.ref?.dispose();
    this.ref = undefined;
  }
}
