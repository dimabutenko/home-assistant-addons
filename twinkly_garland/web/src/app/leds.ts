// The LEDs of a garland on a canvas: a still frame (the live preview) or a short loop (a thumbnail).
import { Component, ElementRef, effect, input, viewChild } from '@angular/core';

@Component({
  selector: 'app-leds',
  template: `<canvas #c></canvas>`,
  // dark in both themes: LEDs are lights
  styles: `
    :host { display: block; color-scheme: dark; background: var(--mat-sys-surface-container-lowest); border-radius: var(--mat-sys-corner-medium); }
    canvas { display: block; width: 100%; max-height: var(--leds-max, 42vh); object-fit: contain; }`,
})
export class Leds {
  readonly layout = input.required<[number, number][]>();
  readonly frames = input.required<Uint8Array[]>();
  readonly fps = input(12);
  readonly width = input(480);
  readonly radius = input(2.6);
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('c');

  constructor() {
    effect(onCleanup => {
      const canvas = this.canvas().nativeElement, layout = this.layout(), frames = this.frames(), fps = this.fps(), radius = this.radius();
      if (!layout.length || !frames.length) return;
      const xs = layout.map(p => p[0]), ys = layout.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const pad = radius * 2 + 2, w = this.width(), sc = (w - 2 * pad) / ((x1 - x0) || 1);
      const height = Math.round((y1 - y0) * sc + 2 * pad);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== height) canvas.height = height;
      const g = canvas.getContext('2d')!;
      const draw = (f: Uint8Array) => {
        g.clearRect(0, 0, w, height);
        layout.forEach((p, i) => {
          g.fillStyle = `rgb(${f[3 * i]},${f[3 * i + 1]},${f[3 * i + 2]})`;
          g.beginPath();
          g.arc(pad + (p[0] - x0) * sc, height - pad - (p[1] - y0) * sc, radius, 0, 6.2832);
          g.fill();
        });
      };
      if (frames.length === 1) { draw(frames[0]); return; }
      let k = 0;
      const timer = setInterval(() => draw(frames[k++ % frames.length]), 1000 / fps);
      onCleanup(() => clearInterval(timer));
    });
  }
}
