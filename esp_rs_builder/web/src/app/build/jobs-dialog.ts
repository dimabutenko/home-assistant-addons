import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ApiClient, ApiError } from '../api/api';
import { BuildRecord, Diagnostic, JobStatus } from '../api/types';
import { Confirm } from '../shared/confirm-dialog';
import { Notify } from '../shared/notify.service';
import { PillState, StatusPill } from '../shared/status-pill';
import { AnsiSegment, parseAnsi } from './ansi';
import { STATUS_LABELS, formatDuration, formatSize, isFinal, noImageReason, serialSupported } from './build-logic';
import { flashImage } from './flash';

export interface JobsDialogData {
  device: string;
  /** Start a build of this YAML; without it the dialog only shows the history. */
  yaml?: string;
  /** What to do with the image once the build succeeded. */
  then?: 'download' | 'flash';
  /** The YAML differs from the saved file. */
  unsaved?: boolean;
}

interface LogLine {
  segments: AnsiSegment[];
}

const MAX_LINES = 5000;

/** Live build log, result actions (download / flash) and the build history of one device. */
@Component({
  selector: 'app-jobs-dialog',
  imports: [DatePipe, MatDialogModule, MatButtonModule, MatIconModule, MatProgressBarModule, StatusPill],
  templateUrl: './jobs-dialog.html',
  styleUrl: './jobs-dialog.scss',
})
export class JobsDialog {
  protected readonly data = inject<JobsDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(ApiClient);
  private readonly confirm = inject(Confirm);
  private readonly notify = inject(Notify);

  /** `starting` -> `live` (a job started by this dialog) -> `idle`. */
  protected readonly phase = signal<'idle' | 'starting' | 'live'>('idle');
  protected readonly jobId = signal('');
  protected readonly status = signal<JobStatus | null>(null);
  protected readonly lines = signal<LogLine[]>([]);
  protected readonly title = signal('Build history');
  protected readonly problem = signal('');
  protected readonly diagnostics = signal<Diagnostic[]>([]);
  protected readonly history = signal<BuildRecord[]>([]);
  protected readonly historyError = signal('');
  protected readonly elapsed = signal(0);
  protected readonly flashing = signal(false);
  protected readonly flashPercent = signal(0);
  protected readonly serial = serialSupported();
  protected readonly labels = STATUS_LABELS;
  protected readonly formatDuration = formatDuration;
  protected readonly formatSize = formatSize;
  protected readonly noImageReason = noImageReason;

  private stopWatch: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private startedAt = 0;
  private pending: LogLine[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopWatch?.();
      clearInterval(this.timer);
      clearTimeout(this.flushTimer);
    });
    void this.loadHistory();
    if (this.data.yaml !== undefined) void this.start(this.data.yaml);
  }

  protected pill(s: JobStatus | null): PillState {
    return s === 'succeeded' ? 'ok' : s === 'failed' ? 'failed' : 'building';
  }

  /** A job of this dialog is queued or running. */
  protected get busy(): boolean {
    return this.phase() === 'live';
  }

  protected async start(yaml: string): Promise<void> {
    this.reset('Build');
    this.phase.set('starting');
    const res = await this.api.startBuild(yaml, this.data.device);
    if (!res.ok) {
      this.phase.set('idle');
      if (res.reason === 'invalid') {
        this.diagnostics.set(res.diagnostics);
        this.problem.set('The configuration has errors, so it was not built.');
      } else if (res.reason === 'busy') {
        this.problem.set('Another build is running. Wait for it to finish and try again.');
      } else {
        this.problem.set(res.message);
      }
      return;
    }
    this.follow(res.job.id, res.job.status);
  }

  /** Show the stored log of a finished build. */
  protected async view(r: BuildRecord): Promise<void> {
    if (this.busy || this.phase() === 'starting') return;
    this.reset(`Log of build ${r.id}`);
    this.jobId.set(r.id);
    try {
      this.addText(await this.api.jobLog(r.id));
      this.flushNow();
    } catch (e) {
      this.problem.set(message(e));
    }
  }

  protected async remove(r: BuildRecord): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Delete this build?',
      message: `Build ${r.id} (log, record and image) will be removed.`,
      confirm: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await this.api.deleteJob(r.id);
      if (this.jobId() === r.id) this.reset('Build history');
      await this.loadHistory();
    } catch (e) {
      this.notify.error(message(e));
    }
  }

  protected download(id: string): void {
    const a = document.createElement('a');
    a.href = this.api.firmwareUrl(id);
    a.download = `${this.data.device}.bin`;
    a.click();
  }

  protected async flash(id: string): Promise<void> {
    if (this.flashing()) return;
    this.flashing.set(true);
    this.flashPercent.set(0);
    this.problem.set('');
    const log = (line: string): void => this.pushLine(`[flash] ${line}`);
    try {
      const res = await fetch(this.api.firmwareUrl(id));
      if (!res.ok) throw new Error(`cannot download the image (HTTP ${res.status})`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      log('Pick the serial port of the board in the browser prompt.');
      await flashImage(bytes, { log, progress: (p) => this.flashPercent.set(p) });
      this.notify.info('Flashed. The device restarted.');
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      this.problem.set(`Flashing failed: ${text}`);
      log(`error: ${text}`);
    } finally {
      this.flashing.set(false);
    }
  }

  // ---------- live job ----------

  private follow(id: string, initial: JobStatus): void {
    this.jobId.set(id);
    this.status.set(initial);
    this.phase.set('live');
    void this.loadHistory();
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.elapsed.set(Math.round((Date.now() - this.startedAt) / 1000)), 1000);
    this.stopWatch = this.api.watchJob(
      id,
      (f) => {
        if (f.type === 'log') this.pushLine(f.line);
        else {
          this.status.set(f.status);
          if (isFinal(f.status)) void this.finish(id, f.status);
        }
      },
      () => void this.closed(id),
    );
  }

  /** The socket ended: if no final status arrived (a dropped connection), ask the server once. */
  private async closed(id: string): Promise<void> {
    if (this.jobId() !== id || this.phase() !== 'live') return;
    try {
      const info = await this.api.job(id);
      this.status.set(info.status);
      if (isFinal(info.status)) await this.finish(id, info.status);
      else {
        this.problem.set('The connection to the build was lost. It keeps running; open the history later to see the result.');
        this.phase.set('idle');
        clearInterval(this.timer);
      }
    } catch (e) {
      this.problem.set(message(e));
      this.phase.set('idle');
      clearInterval(this.timer);
    }
  }

  private async finish(id: string, status: JobStatus): Promise<void> {
    if (this.jobId() !== id || this.phase() !== 'live') return;
    clearInterval(this.timer);
    this.stopWatch?.();
    this.stopWatch = null;
    this.flushNow();
    this.phase.set('idle');
    await this.loadHistory();
    if (status === 'succeeded' && this.data.then === 'download') this.download(id);
    else if (status === 'succeeded' && this.data.then === 'flash') await this.flash(id);
  }

  private async loadHistory(): Promise<void> {
    try {
      this.history.set(await this.api.deviceBuilds(this.data.device));
      this.historyError.set('');
    } catch (e) {
      this.historyError.set(message(e));
    }
  }

  // ---------- log buffer (batched so a chatty build does not re-render per line) ----------

  private reset(title: string): void {
    this.stopWatch?.();
    this.stopWatch = null;
    clearInterval(this.timer);
    this.pending = [];
    this.lines.set([]);
    this.title.set(title);
    this.problem.set('');
    this.diagnostics.set([]);
    this.status.set(null);
    this.jobId.set('');
    this.elapsed.set(0);
    this.phase.set('idle');
  }

  private pushLine(text: string): void {
    this.pending.push({ segments: parseAnsi(text) });
    this.flushTimer ??= setTimeout(() => this.flushNow(), 100);
  }

  private addText(text: string): void {
    const lines = text.replace(/\n$/, '').split('\n');
    for (const line of lines) this.pending.push({ segments: parseAnsi(line) });
  }

  private flushNow(): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (!this.pending.length) return;
    const merged = [...this.lines(), ...this.pending];
    this.pending = [];
    this.lines.set(merged.length > MAX_LINES ? merged.slice(-MAX_LINES) : merged);
    queueMicrotask(() => document.querySelector('.jobs-log')?.scrollTo({ top: Number.MAX_SAFE_INTEGER }));
  }
}

function message(e: unknown): string {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Something went wrong';
}
