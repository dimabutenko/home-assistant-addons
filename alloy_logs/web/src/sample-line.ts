// A beginning of a line from a real one: taken from the live debugging of the component or pasted, then selected. The
// line stays in this component only. The model is in model/sample.ts.
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MAX_CAPTURED, readStream } from './model/capture.ts';
import { INPUTS } from './model/controls.ts';
import { beginningRegex, matchedPart, splitParts } from './model/sample.ts';
import { Editor } from './editor.ts';

const LIMIT = 5 * 60_000;
const PAUSE = 2000;

@Component({
  selector: 'app-sample-line',
  imports: [MatButtonModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="note">{{ hints.sampleEnters }}</p>
    <div>
      <button matButton="outlined" type="button" class="from-log" (click)="reading() ? stop() : read()">
        {{ reading() ? 'Stop' : 'From the log' }}</button>
    </div>
    @if (state(); as said) { <p class="note state" role="status">{{ said }}</p> }
    @if (lines().length) {
      <ul class="lines" aria-label="Lines from the log">
        @for (line of lines(); track $index) {
          <li><button type="button" class="code" (click)="pick(line)">{{ line }}</button></li>
        }
      </ul>
    }
    <mat-form-field subscriptSizing="dynamic" floatLabel="always">
      <mat-label>Sample line</mat-label>
      <textarea #sample matInput class="code sample" rows="3" spellcheck="false" placeholder="or paste a line here"
        [value]="line()" (input)="line.set(sample.value)" (select)="select(sample)" (selectionchange)="select(sample)"></textarea>
    </mat-form-field>
    @if (!end()) {
      @if (line()) { <p class="note">{{ hints.sampleSelect }}</p> }
    } @else {
      <p class="note">{{ hints.sampleParts }}</p>
      <div class="parts" role="group" aria-label="Parts of the beginning">
        @for (part of parts(); track $index; let i = $index) {
          @if (part.kind === 'text') {
            <span class="code literal">{{ part.text.replaceAll(' ', '␣') }}</span>
          } @else {
            <button type="button" class="code part" [class.any]="part.any" [attr.aria-pressed]="part.any" (click)="toggle(i)">
              {{ part.any ? 'any ' + part.kind : part.text }}</button>
          }
        }
      </div>
      <p class="code box regex">^{{ regex() }}</p>
      <p class="code box matched">@if (matched() !== undefined) {<mark>{{ matched() }}</mark>{{ line().slice(matched()!.length) }}}
        @else {The line does not match.}</p>
      <div><button matButton="filled" type="button" class="use" (click)="used.emit(regex())">Use as a variant</button></div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 8px;
      border: 1px dashed var(--mat-sys-outline-variant); border-radius: 8px; }
    p { margin: 0; }
    mat-form-field { width: 100%; }
    .note { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .lines { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow: auto;
      border: 1px solid var(--mat-sys-outline-variant); border-radius: 8px; }
    li + li { border-top: 1px solid var(--mat-sys-outline-variant); }
    .lines button { display: block; width: 100%; min-height: 40px; padding: 6px 8px; border: 0; background: none;
      color: inherit; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; cursor: pointer; }
    .lines button:hover { background: var(--mat-sys-surface-container-high); }
    .parts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
    .literal { white-space: pre-wrap; overflow-wrap: anywhere; }
    .part { min-height: 32px; max-width: 100%; padding: 4px 8px; border: 1px solid transparent; border-radius: 6px;
      background: var(--mat-sys-surface-container-high); color: inherit; overflow-wrap: anywhere; cursor: pointer; }
    .part.any { border-color: var(--mat-sys-primary); color: var(--mat-sys-primary); }
    .box { padding: 8px; border-radius: 8px; background: var(--mat-sys-surface-container); white-space: pre-wrap;
      overflow-wrap: anywhere; }
    mark { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
  `,
})
export class SampleLine {
  /** The regex of the beginning, without `^`. */
  readonly used = output<string>();
  protected readonly hints = INPUTS;
  private readonly editor = inject(Editor);

  protected readonly lines = signal<string[]>([]);
  protected readonly reading = signal(false);
  private readonly failure = signal('');
  private readonly asked = signal(false);
  protected readonly line = signal('');
  /** Where the selected beginning ends; another line has none. */
  protected readonly end = linkedSignal({ source: this.line, computation: () => 0 });
  protected readonly parts = linkedSignal(() => splitParts(this.line().slice(0, this.end())));
  protected readonly regex = computed(() => beginningRegex(this.parts()));
  protected readonly matched = computed(() => matchedPart(this.parts(), this.line()));
  protected readonly state = computed(() => {
    if (this.failure()) return this.failure();
    if (!this.asked()) return '';
    const count = this.lines().length;
    if (this.reading()) return count ? INPUTS.samplePick : INPUTS.sampleWaiting;
    return count ? '' : INPUTS.sampleStopped;
  });

  private running: AbortController | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected stop() {
    this.running?.abort();
    this.reading.set(false);
  }

  protected read() {
    const id = this.editor.componentId()!;
    const control = new AbortController();
    this.running = control;
    this.lines.set([]);
    this.failure.set('');
    this.asked.set(true);
    this.reading.set(true);
    const timer = setTimeout(() => this.stop(), LIMIT);
    this.follow(id, control.signal)
      .catch((e: Error) => {
        if (control.signal.aborted) return;
        this.failure.set(/live debugging.*disabled/i.test(e.message) ? INPUTS.sampleOff : `The log cannot be read: ${e.message}`);
        this.stop();
      })
      .finally(() => clearTimeout(timer));
  }

  private async follow(id: string, signal: AbortSignal) {
    // A stream without entries is cut by the proxy after a while: open it again.
    while (!signal.aborted) {
      const response = await fetch(`../api/v0/web/debug/${id}?sampleProb=1`, { signal });
      if (!response.ok || !response.body) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done || signal.aborted) break;
        const { entries, rest } = readStream(buffer + value);
        buffer = rest;
        if (entries.length) this.lines.update((all) => [...all, ...entries.map((e) => e.line)].slice(0, MAX_CAPTURED));
        if (this.lines().length >= MAX_CAPTURED) this.stop();
      }
      if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, PAUSE));
    }
  }

  protected pick(line: string) {
    this.stop();
    this.asked.set(false);
    this.lines.set([]);
    this.line.set(line);
  }

  protected select(field: HTMLTextAreaElement) {
    // A tap that only places the cursor keeps the last selection.
    if (field.selectionEnd > field.selectionStart) this.end.set(field.selectionEnd);
  }

  protected toggle(at: number) {
    this.parts.update((all) => all.map((p, i) => (i === at ? { ...p, any: !p.any } : p)));
  }
}
