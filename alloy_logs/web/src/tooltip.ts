// The only tooltip of the page, for tiles, lines and everything that carries a hint: it opens on hover, on keyboard focus
// and on a tap, and closes on Escape, a tap elsewhere or when the view moves. On the CDK overlay, which sets its place
// through the CSSOM, as the CSP of the page requires.
import { Overlay } from '@angular/cdk/overlay';
import type { FlexibleConnectedPositionStrategyOrigin, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Directive, ElementRef, inject, Injectable, input } from '@angular/core';

export interface Tip {
  title?: string;
  lines: string[];
  counters?: [string, string][];
}

const ID = 'tip';

@Component({
  selector: 'app-tip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { id: ID, role: 'tooltip', class: 'tip' },
  template: `
    @if (tip().title) { <strong>{{ tip().title }}</strong> }
    @for (line of tip().lines; track $index) { <span>{{ line }}</span> }
    @if (tip().counters?.length) {
      <dl>@for (c of tip().counters; track c[0]) { <div><dt>{{ c[0] }}</dt><dd>{{ c[1] }}</dd></div> }</dl>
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
  /** What the shown tooltip belongs to; a tap on it does not count as elsewhere. */
  private owner?: Element;

  constructor() {
    const document = inject(DOCUMENT);
    const elsewhere = (e: Event) => {
      if (!this.owner?.contains(e.target as Node)) this.close();
    };
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && this.close();
    const moved = () => this.close();
    const events = ['pointerdown', 'wheel', 'scroll'] as const;
    events.forEach((name) => document.addEventListener(name, elsewhere, true));
    document.addEventListener('keydown', escape, true);
    addEventListener('resize', moved);
    inject(DestroyRef).onDestroy(() => {
      events.forEach((name) => document.removeEventListener(name, elsewhere, true));
      document.removeEventListener('keydown', escape, true);
      removeEventListener('resize', moved);
    });
  }

  show(origin: FlexibleConnectedPositionStrategyOrigin, tip: Tip) {
    this.close();
    const positionStrategy = this.overlay.position().flexibleConnectedTo(origin).withPush(true).withViewportMargin(8)
      .withPositions([
        { originX: 'center', originY: 'bottom', overlayX: 'center', overlayY: 'top', offsetY: 6 },
        { originX: 'center', originY: 'top', overlayX: 'center', overlayY: 'bottom', offsetY: -6 },
      ]);
    this.ref = this.overlay.create({ positionStrategy, panelClass: 'tip-pane' });
    this.ref.attach(new ComponentPortal(TipBubble)).setInput('tip', tip);
    if (origin instanceof Element) {
      this.owner = origin;
      origin.setAttribute('aria-describedby', ID);
    }
  }

  close() {
    this.ref?.dispose();
    this.ref = undefined;
    this.owner?.removeAttribute('aria-describedby');
    this.owner = undefined;
  }
}

/** Gives an element a tooltip; a `?` mark and a term of a source text also open it on a click or a tap. */
@Directive({
  selector: '[appTip]',
  host: {
    '(pointerenter)': 'hover($event)',
    '(pointerleave)': 'leave($event)',
    '(focus)': 'focus()',
    '(blur)': 'tips.close()',
    '(click)': 'click($event)',
  },
})
export class TipFor {
  /** A text, or a whole tip; nothing: the element has none. */
  readonly appTip = input.required<string | Tip | undefined>();
  protected readonly tips = inject(Tooltips);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.element.hasAttribute('aria-describedby')) this.tips.close();
    });
  }

  private show() {
    const tip = this.appTip();
    if (tip) this.tips.show(this.element, typeof tip === 'string' ? { lines: [tip] } : tip);
  }

  // A touch ends with a leave of its own: only the mouse opens and closes by hovering.
  protected hover(event: PointerEvent) {
    if (event.pointerType === 'mouse') this.show();
  }

  protected leave(event: PointerEvent) {
    if (event.pointerType === 'mouse') this.tips.close();
  }

  protected focus() {
    if (this.element.matches(':focus-visible')) this.show();
  }

  protected click(event: Event) {
    if (!this.element.matches('.hint, .term')) return;
    event.stopPropagation();
    this.show();
  }
}
