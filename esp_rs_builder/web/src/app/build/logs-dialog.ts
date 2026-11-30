import { Component, DestroyRef, ElementRef, InjectionToken, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { AnsiSegment, parseAnsi } from './ansi';
import { serialSupported } from './build-logic';
import { DeviceLine, LevelFilter, LineSplitter, MAX_LOG_LINES, appendCapped, passes, stamp, toText } from './log-logic';
import { MonitorState, SerialLike, SerialMonitor } from './serial-monitor';

export interface LogsDialogData {
  device: string;
}

/** Where Web Serial comes from (replaced by a fake in specs). */
export const SERIAL_API = new InjectionToken<SerialLike | null>('SERIAL_API', {
  providedIn: 'root',
  factory: () => (serialSupported() ? (navigator as unknown as { serial: SerialLike }).serial : null),
});

interface ViewLine {
  time: string;
  segments: AnsiSegment[];
}

const STATE_LABELS: Record<MonitorState, string> = {
  disconnected: 'Not connected',
  connecting: 'Choose the serial port of the board...',
  connected: 'Connected',
  reconnecting: 'Reconnecting...',
};

/** Live device log over Web Serial: level / text filter, pause, clear, download. Never writes to the device. */
@Component({
  selector: 'app-logs-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatSelectModule],
  templateUrl: './logs-dialog.html',
  styleUrl: './logs-dialog.scss',
})
export class LogsDialog {
  protected readonly data = inject<LogsDialogData>(MAT_DIALOG_DATA);
  private readonly serial = inject(SERIAL_API);

  protected readonly supported = this.serial !== null;
  protected readonly state = signal<MonitorState>('disconnected');
  protected readonly note = signal('');
  protected readonly lines = signal<DeviceLine[]>([]);
  protected readonly level = signal<LevelFilter>('all');
  protected readonly query = signal('');
  /** While paused, only this many lines are shown (new lines keep arriving behind it). */
  protected readonly frozen = signal<number | null>(null);
  protected readonly labels = STATE_LABELS;

  protected readonly shown = computed<ViewLine[]>(() => {
    const all = this.lines();
    const n = this.frozen();
    const level = this.level();
    const q = this.query();
    return (n === null ? all : all.slice(0, n))
      .filter((l) => passes(l.text, level, q))
      .map((l) => ({ time: stamp(l.t), segments: parseAnsi(l.text) }));
  });
  protected readonly behind = computed(() => {
    const n = this.frozen();
    return n === null ? 0 : this.lines().length - n;
  });

  private readonly view = viewChild<ElementRef<HTMLElement>>('view');
  private readonly splitter = new LineSplitter();
  private pending: string[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private monitor: SerialMonitor | null = null;

  constructor() {
    if (this.serial) {
      this.monitor = new SerialMonitor(this.serial, {
        data: (text) => this.onData(text),
        state: (s, note) => {
          this.state.set(s);
          this.note.set(note ?? '');
          if (s !== 'connected') this.flushNow(true);
        },
      });
    }
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.flushTimer);
      void this.monitor?.disconnect();
    });
  }

  protected get active(): boolean {
    return this.state() !== 'disconnected';
  }

  protected connect(): void {
    void this.monitor?.connect();
  }

  protected disconnect(): void {
    void this.monitor?.disconnect();
  }

  protected togglePause(): void {
    this.frozen.set(this.frozen() === null ? this.lines().length : null);
  }

  protected clear(): void {
    this.lines.set([]);
    this.frozen.update((f) => (f === null ? null : 0));
  }

  protected download(): void {
    const blob = new Blob([toText(this.lines())], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${this.data.device}-log.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  private onData(text: string): void {
    this.pending.push(...this.splitter.push(text));
    if (this.pending.length && this.flushTimer === undefined) this.flushTimer = setTimeout(() => this.flushNow(false), 100);
  }

  private flushNow(withRest: boolean): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (withRest) {
      const rest = this.splitter.flush();
      if (rest) this.pending.push(rest);
    }
    if (!this.pending.length) return;
    const t = Date.now();
    const added = this.pending.map((text) => ({ t, text }));
    this.pending = [];
    const res = appendCapped(this.lines(), added, MAX_LOG_LINES);
    this.lines.set(res.lines);
    this.frozen.update((f) => (f === null ? null : Math.max(0, f - res.dropped)));
    this.scrollToEnd();
  }

  private scrollToEnd(): void {
    const el = this.view()?.nativeElement;
    if (!el || this.frozen() !== null) return;
    const follow = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (follow) setTimeout(() => (el.scrollTop = el.scrollHeight));
  }
}
