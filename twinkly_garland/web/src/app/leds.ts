// The LEDs of a garland on a canvas: a still frame (the live preview) or a short loop (a thumbnail).
import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';

@Component({
  selector: 'app-leds',
  template: `<div class="box" [class.light]="light()" [style.background]="background() || null" [style.--ratio]="size().ratio"><canvas #c></canvas><ng-content /></div>`,
  // dark in both themes unless given another background: LEDs are lights. The box is as wide as the garland, in the middle.
  styles: `
    :host { display: block; }
    .box { position: relative; box-sizing: border-box; margin: 0 auto; padding: 4px; color-scheme: dark;
      width: min(100%, calc(var(--leds-max, 42vh) * var(--ratio) + 8px)); min-width: min(100%, 128px);
      background: var(--mat-sys-surface-container-lowest); border-radius: var(--mat-sys-corner-medium); }
    .box.light { color-scheme: light; }
    canvas { display: block; width: 100%; max-height: var(--leds-max, 42vh); object-fit: contain; }`,
})
export class Leds {
  readonly layout = input.required<[number, number][]>();
  readonly frames = input.required<Uint8Array[]>();
  readonly fps = input(12);
  readonly width = input(480);
  readonly radius = input(2.6);
  /** #rrggbb, empty: the dark surface of the theme. */
  readonly background = input('');
  protected readonly light = computed(() => {
    const n = parseInt(this.background().slice(1) || '0', 16);
    return 0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255) > 110;
  });
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('c');
  /** In or near the window: a library of 50 moving pictures is too much for a phone. */
  private readonly seen = signal(false);

  protected readonly size = computed(() => {
    const layout = this.layout(), w = this.width(), pad = this.radius() * 2 + 2;
    const xs = layout.map(p => p[0]), ys = layout.map(p => p[1]);
    const x0 = layout.length ? Math.min(...xs) : 0, y0 = layout.length ? Math.min(...ys) : 0;
    const x1 = layout.length ? Math.max(...xs) : 0, y1 = layout.length ? Math.max(...ys) : 0;
    const sc = (w - 2 * pad) / ((x1 - x0) || 1);
    const height = Math.round((y1 - y0) * sc + 2 * pad);
    return { x0, y0, sc, pad, w, height, ratio: w / height };
  });

  constructor() {
    const observer = new IntersectionObserver(entries => this.seen.set(entries[entries.length - 1].isIntersecting), { rootMargin: '100px' });
    observer.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    effect(onCleanup => {
      const canvas = this.canvas().nativeElement, layout = this.layout(), frames = this.frames(), fps = this.fps();
      const radius = this.radius(), light = this.light(), { x0, y0, sc, pad, w, height } = this.size();
      if (!layout.length || !frames.length) return;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== height) canvas.height = height;
      const g = canvas.getContext('2d')!;
      const draw = (f: Uint8Array) => {
        g.clearRect(0, 0, w, height);
        // on a light background a rim keeps the pale LEDs visible
        g.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        layout.forEach((p, i) => {
          g.fillStyle = `rgb(${f[3 * i]},${f[3 * i + 1]},${f[3 * i + 2]})`;
          g.beginPath();
          g.arc(pad + (p[0] - x0) * sc, height - pad - (p[1] - y0) * sc, radius, 0, 6.2832);
          g.fill();
          if (light) g.stroke();
        });
      };
      if (frames.length === 1 || !this.seen()) { draw(frames[0]); return; }
      let k = 0;
      const timer = setInterval(() => draw(frames[k++ % frames.length]), 1000 / fps);
      onCleanup(() => clearInterval(timer));
    });
  }
}
