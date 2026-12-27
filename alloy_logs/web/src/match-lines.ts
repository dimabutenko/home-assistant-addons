// What the expression of the block editor matches: lines of the live debugging or pasted ones, checked by the backend
// with the RE2 that Alloy uses. The lines stay in this component and in the request.
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { capturedValues, entryParts, filtered, MAX_MATCH_LINES, pastedLines, segments } from './model/match.ts';
import type { EntryPart, Filtered, LineFilter, MatchReply } from './model/match.ts';
import type { RegexUse } from './model/fields.ts';
import { pickedOffers } from './model/regex-edit.ts';
import type { Picked } from './model/regex-edit.ts';
import type { Block } from './model/regex.ts';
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
    <h3>Try it on {{ use() === 'keys' ? 'names' : 'lines' }}</h3>
    @for (said of about(); track said) { <p class="note about">{{ said }}</p> }
    @if (note(); as said) { <p class="note source">{{ said }}</p> }
    @if (component()) {
      <div>
        <button matButton="outlined" type="button" class="from-log" (click)="toggle()">
          {{ live.reading() ? 'Stop' : 'From the log' }}</button>
      </div>
      @if (state(); as said) { <p class="note state" role="status">{{ said }}</p> }
    }
    <mat-form-field subscriptSizing="dynamic" floatLabel="always">
      <mat-label>{{ pastedLabel() }}, one per line</mat-label>
      <textarea matInput class="pasted" rows="2" spellcheck="false" [value]="pasted()"
        (input)="pasted.set($any($event.target).value)"></textarea>
    </mat-form-field>
    @if (failure()) { <p class="failure" role="status">{{ failure() }}</p> }
    @if (rows(); as rows) {
      <p class="count" role="status">{{ found() }} of {{ rows.length }} {{ filters() ? 'pass' : use() === 'firstline' ? 'start an entry' : 'match' }}</p>
      @if (more()) { <p class="note">Only the first {{ limit }} lines are checked.</p> }
      <ul aria-label="Checked lines">
        @for (row of rows; track $index) {
          <li [class.miss]="!row.matched">
            <span class="mark" role="img" [attr.aria-label]="row.label">{{ row.mark }}</span>
            <div>
              <p class="line">@for (part of row.parts; track $index) {@if (part.matched) {<mark [class.captured]="part.captured">{{
                part.text }}</mark>} @else {<span>{{ part.text }}</span>}}</p>
              @if (row.after; as after) {
                <!-- Not of the class line: a piece selected here does not become a block. -->
                <p class="after"><span aria-label="after the replacement">→ </span>@for (part of after; track $index) {@if (part.matched) {<ins>{{
                  part.text }}</ins>} @else {<span>{{ part.text }}</span>}} @empty {<i>an empty line</i>}</p>
              }
              @if (row.why) { <p class="note why">{{ row.why }}</p> }
              @for (value of row.captured; track $index) { <p class="value">{{ value.name }} = <b>{{ value.value }}</b></p> }
            </div>
          </li>
        }
      </ul>
      @if (pickable()) {
        <!-- A place of its own height under the lines: were they to move while the mouse selects, the selection would. -->
        <div class="slot">
          @if (picked(); as piece) {
            <p class="piece">Add <code>{{ piece.text }}</code> as</p>
            <div class="picked" role="group" aria-label="Add the selected piece as a block">
              @for (offer of offers(); track offer.name) {
                <button matButton="outlined" type="button" (mousedown)="$event.preventDefault()" (click)="addBlock(offer.block)">
                  {{ offer.name }}</button>
              }
            </div>
          } @else { <p class="note">{{ hint() || pickHint }}</p> }
        </div>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin-top: 4px; }
    p { margin: 0; }
    h3 { margin: 4px 0 0; font-size: 14px; }
    mat-form-field { width: 100%; }
    .note { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .failure { color: var(--mat-sys-error); overflow-wrap: anywhere; }
    .pasted, .line, .value, .after { font: 13px/1.5 ui-monospace, Consolas, monospace; }
    ul { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow: auto;
      border: 1px solid var(--mat-sys-outline-variant); border-radius: 8px; }
    li { display: flex; gap: 8px; padding: 6px 8px; }
    li + li { border-top: 1px solid var(--mat-sys-outline-variant); }
    li > div { min-width: 0; }
    .mark { flex: none; color: var(--mat-sys-primary); }
    .miss .mark, .miss .line { color: var(--mat-sys-on-surface-variant); }
    .line { white-space: pre-wrap; overflow-wrap: anywhere; }
    .after { white-space: pre-wrap; overflow-wrap: anywhere; }
    ins { text-decoration: none; background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container); }
    .value { color: var(--mat-sys-on-surface-variant); white-space: pre-wrap; overflow-wrap: anywhere; }
    mark { background: color-mix(in srgb, var(--mat-sys-primary) 28%, transparent); color: inherit; }
    .slot { min-height: 66px; }
    .piece { height: 22px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .piece code { white-space: pre; font-size: 13px; }
    .picked { display: flex; flex-wrap: wrap; gap: 4px 6px; margin-top: 4px; }
    @media (max-width: 500px) { .slot { min-height: 110px; } }
    mark.captured { background: var(--mat-sys-primary); color: var(--mat-sys-on-primary); }
  `,
})
export class MatchLines {
  readonly regex = input('');
  /** Instead of one regex: the line filters of a selector, which a line has to pass all. */
  readonly filters = input<LineFilter[] | undefined>(undefined);
  /** What a selection does, where it is not the usual. */
  readonly hint = input('');
  readonly use = input.required<RegexUse>();
  /** The extracted value the stage reads instead of the line. */
  readonly reads = input<string | undefined>(undefined);
  /** The new text of stage.replace. */
  readonly replacement = input<string | undefined>(undefined);
  /** There are blocks to add to. */
  readonly pickable = input.required<boolean>();
  /** A block made from a piece selected in a line. */
  readonly add = output<{ block: Block; atStart: boolean }>();

  protected readonly pickHint = INPUTS.matchPick;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The last piece selected in a line. It stays when a tap on a button takes the selection away. */
  protected readonly picked = signal<Picked | undefined>(undefined);
  protected readonly offers = computed(() => pickedOffers(this.picked()?.text ?? '', this.use() === 'rule'));
  private readonly selected = () => this.pick();

  private readonly editor = inject(Editor);
  protected readonly live = new LiveLines();
  protected readonly limit = MAX_MATCH_LINES;
  protected readonly pasted = signal('');

  /** Pasted only: label values, names of keys, a piece of text, or the extracted value named by `source`. */
  protected readonly values = computed(() => ['rule', 'keys', 'skip'].includes(this.use()) || !!this.reads());
  protected readonly pastedLabel = computed(() => {
    if (this.use() === 'keys') return 'Names';
    if (this.use() === 'skip') return 'Pasted texts';
    return this.values() ? 'Values' : 'Pasted lines';
  });
  /** The component whose live debugging shows what the expression reads. */
  protected readonly component = computed(() => {
    const id = this.editor.componentId();
    return !this.values() && id?.startsWith('loki.process.') ? id : undefined;
  });
  protected readonly note = computed(() => {
    if (this.use() === 'rule') return INPUTS.matchRule;
    if (this.use() === 'keys') return INPUTS.matchKeys;
    if (this.use() === 'skip') return INPUTS.matchSkip;
    if (this.reads()) return `The stage reads the extracted value “${this.reads()}”, not the line: paste its values.`;
    return this.component() ? INPUTS.sampleEnters : '';
  });
  /** What the result below means for this field. */
  protected readonly about = computed(() => {
    const reply = this.answer()?.reply;
    const names = reply && reply.error === undefined ? reply.names : undefined;
    switch (this.use()) {
      case 'replace': return [
        names && !names.length ? INPUTS.matchNoGroup : INPUTS.matchReplace,
        ...(this.replacement()?.includes('{{') ? [INPUTS.matchTemplate] : []),
      ];
      case 'extract': return [names && !names.some(Boolean) ? INPUTS.matchNoName : INPUTS.matchExtract];
      case 'firstline': return [INPUTS.matchFirstline];
      default: return [];
    }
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
  /** The reply and the lines it is about; `checked` in place of the reply's lines for line filters. */
  protected readonly answer = signal<{ lines: string[]; reply: MatchReply; checked?: Filtered[] } | undefined>(undefined);
  protected readonly failure = signal('');
  protected readonly rows = computed(() => {
    const answer = this.answer();
    if (!answer || answer.reply.error !== undefined || !answer.lines.length) return undefined;
    const { checked } = answer;
    if (checked) {
      return answer.lines.map((line, i) => {
        const { passes, spans, why } = checked[i];
        return {
          matched: passes,
          mark: passes ? '✓' : '✗',
          label: passes ? 'passes' : 'does not pass',
          parts: segments(line, null, spans).map((s) => ({ ...s, matched: s.captured, captured: false })),
          after: undefined,
          why: why.join('; '),
          captured: [],
        };
      });
    }
    const { names, lines } = answer.reply;
    const parts = this.use() === 'firstline' ? entryParts(lines.map((l) => !!l.match)) : undefined;
    return answer.lines.map((line, i) => {
      const { match, groups, replaced } = lines[i];
      // With groups stage.replace marks what it replaces, in every match; else the first match.
      const marked = replaced && names.length ? replaced.spans : undefined;
      // Only a named group of stage.regex gives a value.
      const values = this.use() === 'extract' ? groups?.map((g, n) => (names[n] ? g : null)) : groups;
      return {
        matched: !!match,
        ...this.sign(!!match, parts?.[i]),
        parts: marked
          ? segments(line, null, marked).map((s) => ({ ...s, matched: s.captured, captured: false }))
          : segments(line, match, groups),
        after: replaced && segments(replaced.after, null, replaced.inserted).filter((s) => s.text)
          .map((s) => ({ text: s.text, matched: s.captured })),
        why: '',
        captured: replaced ? [] : capturedValues(line, names, values),
      };
    });
  });
  protected readonly found = computed(() => this.rows()?.filter((r) => r.matched).length ?? 0);

  private sign(matched: boolean, part?: EntryPart): { mark: string; label: string } {
    if (part === 'start') return { mark: '▶', label: 'starts an entry' };
    if (part === 'joined') return { mark: '↳', label: 'joined to the entry above' };
    if (part === 'alone') return { mark: '–', label: 'before the first start, stays on its own' };
    return matched ? { mark: '✓', label: 'matches' } : { mark: '✗', label: 'does not match' };
  }

  private timer: ReturnType<typeof setTimeout> | undefined;
  private sent = 0;

  constructor() {
    effect(() => {
      this.regex();
      this.filters();
      this.lines();
      // Lines that keep arriving must not put the request off for ever.
      this.timer ??= setTimeout(() => this.check(), DELAY);
    });
    document.addEventListener('selectionchange', this.selected);
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
    this.sent++;
    document.removeEventListener('selectionchange', this.selected);
  }

  private lineOf(node: Node): HTMLElement | null {
    const line = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('.line') ?? null;
    return line && this.element.contains(line) ? line : null;
  }

  private pick() {
    const selection = document.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    const line = this.lineOf(range.startContainer);
    // A selection elsewhere changes nothing; a click in a line, or a selection over several, drops the piece.
    if (!line) return;
    const text = range.toString();
    const rest = document.createRange();
    rest.selectNodeContents(line);
    rest.setStart(range.startContainer, range.startOffset);
    // A selection to the end of a line may end in the next element; one that takes more than this line does not count.
    if (!text || !rest.toString().startsWith(text)) return this.picked.set(undefined);
    const before = document.createRange();
    before.setStart(line, 0);
    before.setEnd(range.startContainer, range.startOffset);
    this.picked.set({ text, atStart: !before.toString() });
  }

  protected addBlock(block: Block) {
    this.add.emit({ block, atStart: this.picked()!.atStart });
    this.picked.set(undefined);
    document.getSelection()?.removeAllRanges();
  }

  protected toggle() {
    if (this.live.reading()) this.live.stop();
    else this.live.read(this.component()!);
  }

  private async check() {
    this.timer = undefined;
    const request = ++this.sent;
    const lines = this.lines().slice(0, MAX_MATCH_LINES);
    const filters = this.filters();
    const replacement = this.use() === 'replace' ? this.replacement() ?? '' : undefined;
    try {
      let answer: { lines: string[]; reply: MatchReply; checked?: Filtered[] };
      if (filters) {
        const replies = await Promise.all(filters.map(async ({ number, regex }) => {
          const reply = await this.ask({ regex, wholeValue: false, lines });
          return reply.error === undefined ? reply : { ...reply, error: `Condition ${number}: ${reply.error}` };
        }));
        const failed = replies.find((reply) => reply.error !== undefined);
        answer = { lines, reply: failed ?? { names: [], lines: [] }, checked: failed ? undefined : filtered(lines.length, filters, replies) };
      } else {
        answer = { lines, reply: await this.ask({ regex: this.regex(), wholeValue: this.use() === 'rule', lines, replacement }) };
      }
      if (request !== this.sent) return;
      this.answer.set(answer);
      this.failure.set('');
    } catch (e) {
      if (request !== this.sent) return;
      this.answer.set(undefined);
      this.failure.set(`The lines cannot be checked: ${(e as Error).message}`);
    }
  }

  private async ask(body: object): Promise<MatchReply> {
    const response = await fetch('api/match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const reply = await response.json().catch(() => ({})) as MatchReply;
    if (!response.ok) throw new Error(reply.error ?? `HTTP ${response.status}`);
    return reply;
  }
}
