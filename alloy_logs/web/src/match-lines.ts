// What the expression of the block editor matches: lines of the live debugging or pasted ones, checked by the backend
// with the RE2 that Alloy uses. The lines stay in this component and in the request.
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { capturedValues, MAX_MATCH_LINES, pastedLines, segments } from './model/match.ts';
import type { MatchReply } from './model/match.ts';
import { INPUTS } from './model/controls.ts';
import { Editor } from './editor.ts';
import { LiveLines } from './live-lines.ts';

/** A change is sent this long after it, together with what follows it until then. */
const DELAY = 250;

@Component({
  selector: 'app-match-lines',
  imports: [MatButtonModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (answer()?.reply?.error; as error) { <p class="failure compile" role="status">{{ error }}</p> }
    <h3>Try it on lines</h3>
    @if (note(); as said) { <p class="note source">{{ said }}</p> }
    @if (component()) {
      <div>
        <button matButton="outlined" type="button" class="from-log" (click)="toggle()">
          {{ live.reading() ? 'Stop' : 'From the log' }}</button>
      </div>
      @if (state(); as said) { <p class="note state" role="status">{{ said }}</p> }
    }
    <mat-form-field subscriptSizing="dynamic" floatLabel="always">
      <mat-label>{{ values() ? 'Values' : 'Pasted lines' }}, one per line</mat-label>
      <textarea matInput class="pasted" rows="2" spellcheck="false" [value]="pasted()"
        (input)="pasted.set($any($event.target).value)"></textarea>
    </mat-form-field>
    @if (failure()) { <p class="failure" role="status">{{ failure() }}</p> }
    @if (rows(); as rows) {
      <p class="count" role="status">{{ found() }} of {{ rows.length }} match</p>
      @if (more()) { <p class="note">Only the first {{ limit }} lines are checked.</p> }
      <ul aria-label="Checked lines">
        @for (row of rows; track $index) {
          <li [class.miss]="!row.matched">
            <span class="mark" role="img" [attr.aria-label]="row.matched ? 'matches' : 'does not match'">
              {{ row.matched ? '✓' : '✗' }}</span>
            <div>
              <p class="line">@for (part of row.parts; track $index) {@if (part.matched) {<mark [class.captured]="part.captured">{{
                part.text }}</mark>} @else {<span>{{ part.text }}</span>}}</p>
              @for (value of row.captured; track $index) { <p class="value">{{ value.name }} = <b>{{ value.value }}</b></p> }
            </div>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin-top: 4px; }
    p { margin: 0; }
    h3 { margin: 4px 0 0; font-size: 14px; }
    mat-form-field { width: 100%; }
    .note { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .failure { color: var(--mat-sys-error); overflow-wrap: anywhere; }
    .pasted, .line, .value { font: 13px/1.5 ui-monospace, Consolas, monospace; }
    ul { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow: auto;
      border: 1px solid var(--mat-sys-outline-variant); border-radius: 8px; }
    li { display: flex; gap: 8px; padding: 6px 8px; }
    li + li { border-top: 1px solid var(--mat-sys-outline-variant); }
    li > div { min-width: 0; }
    .mark { flex: none; color: var(--mat-sys-primary); }
    .miss .mark, .miss .line { color: var(--mat-sys-on-surface-variant); }
    .line { white-space: pre-wrap; overflow-wrap: anywhere; }
    .value { color: var(--mat-sys-on-surface-variant); white-space: pre-wrap; overflow-wrap: anywhere; }
    mark { background: color-mix(in srgb, var(--mat-sys-primary) 28%, transparent); color: inherit; }
    mark.captured { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
  `,
})
export class MatchLines {
  readonly regex = input.required<string>();
  readonly wholeValue = input.required<boolean>();
  /** The extracted value the stage reads instead of the line. */
  readonly reads = input<string | undefined>(undefined);

  private readonly editor = inject(Editor);
  protected readonly live = new LiveLines();
  protected readonly limit = MAX_MATCH_LINES;
  protected readonly pasted = signal('');

  /** Pasted only: a relabel rule reads label values, a stage with `source` an extracted value. */
  protected readonly values = computed(() => this.wholeValue() || !!this.reads());
  /** The component whose live debugging shows what the expression reads. */
  protected readonly component = computed(() => {
    const id = this.editor.componentId();
    return !this.values() && id?.startsWith('loki.process.') ? id : undefined;
  });
  protected readonly note = computed(() => {
    if (this.wholeValue()) return INPUTS.matchRule;
    if (this.reads()) return `The stage reads the extracted value “${this.reads()}”, not the line: paste its values.`;
    return this.component() ? INPUTS.sampleEnters : '';
  });
  protected readonly state = computed(() => {
    if (this.live.failure()) return this.live.failure();
    if (!this.live.asked()) return '';
    const count = this.live.lines().length;
    if (this.live.reading()) return count ? INPUTS.matchArriving : INPUTS.sampleWaiting;
    return count ? '' : INPUTS.sampleStopped;
  });

  private readonly lines = computed(() => [...this.live.lines(), ...pastedLines(this.pasted())]);
  protected readonly more = computed(() => this.lines().length > MAX_MATCH_LINES);
  /** The reply and the lines it is about. */
  protected readonly answer = signal<{ lines: string[]; reply: MatchReply } | undefined>(undefined);
  protected readonly failure = signal('');
  protected readonly rows = computed(() => {
    const answer = this.answer();
    if (!answer || answer.reply.error !== undefined || !answer.lines.length) return undefined;
    return answer.lines.map((line, i) => {
      const { match, groups } = answer.reply.lines[i];
      return { matched: !!match, parts: segments(line, match, groups), captured: capturedValues(line, answer.reply.names, groups) };
    });
  });
  protected readonly found = computed(() => this.rows()?.filter((r) => r.matched).length ?? 0);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private sent = 0;

  constructor() {
    effect(() => {
      this.regex();
      this.lines();
      // Lines that keep arriving must not put the request off for ever.
      this.timer ??= setTimeout(() => this.check(), DELAY);
    });
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
    this.sent++;
  }

  protected toggle() {
    if (this.live.reading()) this.live.stop();
    else this.live.read(this.component()!);
  }

  private async check() {
    this.timer = undefined;
    const request = ++this.sent;
    const lines = this.lines().slice(0, MAX_MATCH_LINES);
    const body = JSON.stringify({ regex: this.regex(), wholeValue: this.wholeValue(), lines });
    try {
      const response = await fetch('api/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const reply = await response.json().catch(() => ({})) as MatchReply;
      if (!response.ok) throw new Error(reply.error ?? `HTTP ${response.status}`);
      if (request !== this.sent) return;
      this.answer.set({ lines, reply });
      this.failure.set('');
    } catch (e) {
      if (request !== this.sent) return;
      this.answer.set(undefined);
      this.failure.set(`The lines cannot be checked: ${(e as Error).message}`);
    }
  }
}
