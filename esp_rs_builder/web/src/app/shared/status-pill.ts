import { Component, computed, input } from '@angular/core';

export type PillState = 'ok' | 'failed' | 'never' | 'building';

export const PILL_LABELS: Record<PillState, string> = {
  ok: 'Built',
  failed: 'Build failed',
  never: 'Never built',
  building: 'Building',
};

/** Build state of a device (the add-on has no online/offline status). */
@Component({
  selector: 'app-status-pill',
  template: `<span class="dot"></span>{{ text() }}`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 24px;
      white-space: nowrap;
      box-sizing: border-box;
      padding: 0 10px;
      border-radius: 12px;
      font-size: var(--ui-text-min);
      border: 1px solid var(--ui-line);
      color: var(--ui-muted);
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
    :host(.ok) { color: #2e9d57; }
    :host(.failed) { color: var(--mat-sys-error); }
    :host(.building) { color: var(--mat-sys-primary); }
    :host(.building) .dot { animation: pulse 1.2s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: 0.3; } }
  `,
  host: { '[class]': 'state()' },
})
export class StatusPill {
  readonly state = input.required<PillState>();
  protected readonly text = computed(() => PILL_LABELS[this.state()]);
}
