// The window of the selector of stage.match (ARCHITECTURE.md, "Block editor"): label conditions, and line conditions
// that are chains of blocks. The conditions and the text are the same selector. The model is in model/selector.ts.
import {
  ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal, viewChildren,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { INPUTS } from './model/controls.ts';
import { writeRegex } from './model/regex.ts';
import type { Block } from './model/regex.ts';
import { addPicked } from './model/regex-edit.ts';
import { edit, newLabel, newLine, parseSelector, readSelector, writeSelector } from './model/selector.ts';
import type { LabelCondition, LabelOp, LineCondition, Selector } from './model/selector.ts';
import { Help } from './help.ts';
import { Icon } from './icon.ts';
import { MatchLines } from './match-lines.ts';
import { RegexBlocks } from './regex-blocks.ts';

export interface SelectorEdit {
  text: string;
}

const LABEL_OPS: LabelOp[] = ['=', '!=', '=~', '!~'];

/** Closes with the new text; nothing: the field is left as it is. */
@Component({
  selector: 'app-selector-editor',
  imports: [
    Help, Icon, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatchLines, RegexBlocks,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Selector of stage.match</h2>
    <mat-dialog-content>
      @if (selector(); as s) {
        <div class="title">
          <h3>Labels</h3>
          <app-help [tip]="hints.selectorLabels" about="Labels" />
        </div>
        @for (c of s.labels; track $index; let i = $index) {
          <div class="label-condition" role="group" [attr.aria-label]="'Label condition ' + (i + 1)">
            <mat-form-field class="name" subscriptSizing="dynamic" floatLabel="always">
              <mat-label>Label</mat-label>
              <input matInput spellcheck="false" [value]="c.name" (input)="label(i, { name: $any($event.target).value.trim() })">
            </mat-form-field>
            <mat-form-field class="op" subscriptSizing="dynamic">
              <mat-select aria-label="Operator" [value]="c.op" (selectionChange)="label(i, { op: $event.value })">
                @for (op of labelOps; track op) { <mat-option [value]="op">{{ op }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field class="value" subscriptSizing="dynamic" floatLabel="always">
              <mat-label>{{ c.op === '=~' || c.op === '!~' ? 'Regex' : 'Value' }}</mat-label>
              <input matInput class="code" spellcheck="false" [value]="c.value" (input)="label(i, { value: $any($event.target).value })">
            </mat-form-field>
            <button matIconButton type="button" class="remove-condition" aria-label="Remove the label condition"
              (click)="removeLabel(i)"><app-icon name="close" /></button>
          </div>
        }
        <div><button matButton="outlined" type="button" class="add-label" (click)="addLabel()">Add label condition</button></div>

        <div class="title">
          <h3>Line, all must hold</h3>
          <app-help [tip]="hints.selectorLines" about="Line" />
        </div>
        @for (c of s.lines; track $index; let i = $index) {
          <section class="line-condition" [class.active]="s.lines.length > 1 && i === active()"
            [attr.aria-label]="'Line condition ' + (i + 1)" (focusin)="chosen.set(i)" (click)="chosen.set(i)">
            <div class="head">
              <mat-form-field class="not" subscriptSizing="dynamic">
                <mat-label>Line condition {{ i + 1 }}</mat-label>
                <mat-select [value]="c.not" (selectionChange)="line(i, { not: $event.value })">
                  <mat-option [value]="false">the line matches</mat-option>
                  <mat-option [value]="true">the line does not match</mat-option>
                </mat-select>
              </mat-form-field>
              <button matIconButton type="button" class="remove-condition" aria-label="Remove the line condition"
                (click)="removeLine(i)"><app-icon name="close" /></button>
            </div>
            <app-regex-blocks [text]="c.regex" use="line" (changed)="line(i, { regex: $event })" />
            <mat-form-field subscriptSizing="dynamic" floatLabel="always">
              <mat-label>Regex</mat-label>
              <textarea matInput class="code regex" spellcheck="false" [rows]="rows(c.regex)" [value]="c.regex"
                (keydown.enter)="$event.preventDefault()" (input)="typeLine(i, $any($event.target).value)"></textarea>
            </mat-form-field>
          </section>
        }
        <div><button matButton="outlined" type="button" class="add-line" (click)="addLine()">Add line condition</button></div>
      } @else {
        <p class="note raw-reason">No conditions for this selector: {{ reason() }}. Edit the text below.</p>
      }

      <mat-form-field class="result-field" floatLabel="always" subscriptSizing="dynamic">
        <mat-label>Result, can be edited</mat-label>
        <textarea matInput class="code result" spellcheck="false" [rows]="rows(text())" [value]="text()"
          (keydown.enter)="$event.preventDefault()" (input)="type($any($event.target).value)"></textarea>
      </mat-form-field>
      @if (unlabelled()) { <p class="warning" role="status">{{ hints.selectorNoLabel }}</p> }
      @if (selector()) {
        <app-match-lines [filters]="filters()" use="line" [pickable]="pickable()" [hint]="pickHint()"
          (add)="addPicked($event.block, $event.atStart)" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" class="cancel" (click)="ref.close()">Cancel</button>
      <button matButton="filled" type="button" class="apply" (click)="apply()">Apply</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content { display: flex; flex-direction: column; gap: 8px; }
    mat-dialog-content > * { flex: none; }
    .title { display: flex; align-items: center; justify-content: space-between; }
    h3 { margin: 4px 0 0; font-size: 14px; }
    mat-form-field { width: 100%; min-width: 0; }
    .label-condition { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 4px; padding-top: 4px; }
    .name { flex: 1 1 9em; width: auto; }
    .op { flex: 0 0 6.5em; }
    .value { flex: 2 1 12em; width: auto; }
    .line-condition { display: flex; flex-direction: column; gap: 4px; padding: 8px;
      border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; }
    .line-condition.active { border-color: var(--mat-sys-primary); }
    .head { display: flex; align-items: center; gap: 4px; }
    .not { flex: 1; }
    .remove-condition { flex: none; --icon-size: 18px; }
    .code { font-family: ui-monospace, Consolas, monospace; font-size: 13px; overflow-wrap: anywhere; }
    .result-field { margin-top: 8px; }
    .note { margin: 0; color: var(--mat-sys-on-surface-variant); }
    .warning { margin: 0; color: light-dark(#8a5300, #ffc46b); }
  `,
})
export class SelectorEditor {
  private readonly data = inject<SelectorEdit>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<SelectorEditor, string>>(MatDialogRef);
  protected readonly hints = INPUTS;
  protected readonly labelOps = LABEL_OPS;
  private readonly chains = viewChildren(RegexBlocks);

  protected readonly text = signal(this.data.text);
  // The conditions stay while they give the text: a condition that is not filled in yet is not a part of it.
  protected readonly selector = linkedSignal<string, Selector | undefined>({
    source: this.text,
    computation: (text, previous) => (previous?.value && writeSelector(previous.value) === text ? previous.value : parseSelector(text)),
  });
  protected readonly reason = computed(() => {
    const read = readSelector(this.text());
    return 'reason' in read ? read.reason : '';
  });
  protected readonly unlabelled = computed(() => parseSelector(this.text())?.labels.length === 0);

  /** The line condition that was used last: a piece selected in a line goes to it. */
  protected readonly chosen = signal(Number.MAX_SAFE_INTEGER);
  protected readonly active = computed(() => Math.min(this.chosen(), (this.selector()?.lines.length ?? 0) - 1));
  /** The line conditions that are filled in, as the lines are checked against them. */
  protected readonly filters = computed(() => (this.selector()?.lines ?? [])
    .map(({ not, regex }, i) => ({ number: i + 1, not, regex })).filter(({ regex }) => regex));
  protected readonly pickable = computed(() => this.active() < 0 || !!this.chains()[this.active()]?.blocks());
  protected readonly pickHint = computed(() =>
    ((this.selector()?.lines.length ?? 0) > 1 ? INPUTS.selectorPick : ''));

  constructor() {
    // A click beside the window or Escape must not lose a change.
    effect(() => (this.ref.disableClose = this.text() !== this.data.text));
  }

  protected rows(text: string) {
    return Math.min(6, Math.ceil(text.length / 60) || 1);
  }

  private set(change: Partial<Selector>) {
    const next = { ...this.selector()!, ...change };
    this.selector.set(next);
    this.text.set(writeSelector(next));
  }

  private reset() {
    this.chains().forEach((chain) => chain.reset());
  }

  protected type(text: string) {
    this.reset();
    this.text.set(text);
  }

  protected label(at: number, change: Partial<LabelCondition>) {
    this.set({ labels: this.selector()!.labels.map((c, i) => (i === at ? edit(c, change) : c)) });
  }

  protected addLabel() {
    this.set({ labels: [...this.selector()!.labels, newLabel()] });
  }

  protected removeLabel(at: number) {
    this.set({ labels: this.selector()!.labels.filter((_, i) => i !== at) });
  }

  protected line(at: number, change: Partial<LineCondition>) {
    this.set({ lines: this.selector()!.lines.map((c, i) => (i === at ? edit(c, change) : c)) });
  }

  protected typeLine(at: number, regex: string) {
    this.chains()[at]?.reset();
    this.line(at, { regex });
  }

  protected addLine() {
    this.chosen.set(this.selector()!.lines.length);
    this.set({ lines: [...this.selector()!.lines, newLine()] });
  }

  protected removeLine(at: number) {
    this.reset();
    this.set({ lines: this.selector()!.lines.filter((_, i) => i !== at) });
  }

  protected addPicked(block: Block, atStart: boolean) {
    if (this.active() >= 0) return this.chains()[this.active()].addPicked(block, atStart);
    // No line condition yet: the piece makes the first one.
    const regex = writeRegex({ ignoreCase: false, variants: addPicked([[]], undefined, block, atStart).variants });
    this.set({ lines: [{ ...newLine(), regex }] });
  }

  protected apply() {
    const text = this.text();
    this.ref.close(text === this.data.text ? undefined : text);
  }
}
