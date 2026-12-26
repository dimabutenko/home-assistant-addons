// The selector of stage.match as conditions, above its text field; the two follow each other. The model is in
// model/selector.ts.
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import type { MatChipInputEvent } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { INPUTS } from './model/controls.ts';
import { withVariant } from './model/sample.ts';
import { editLabel, editLine, newLabel, newLine, parseSelector, writeSelector } from './model/selector.ts';
import type { LabelCondition, LabelOp, LineCondition, LineForm, Selector } from './model/selector.ts';
import { Help } from './help.ts';
import { Icon } from './icon.ts';
import { SampleLine } from './sample-line.ts';

const ENTER = 13;

/** Pieces of regex as chips. Only Enter adds: a comma is a part of a regex such as `\d{1,3}`. */
@Component({
  selector: 'app-pieces',
  imports: [Icon, MatChipsModule, MatFormFieldModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-form-field subscriptSizing="dynamic" floatLabel="always">
      <mat-label>{{ label() }}</mat-label>
      <mat-chip-grid #grid [disabled]="disabled()" [attr.aria-label]="label()">
        @for (item of items(); track $index; let i = $index) {
          <mat-chip-row (removed)="remove(i)">{{ item }}
            <button matChipRemove type="button" [attr.aria-label]="'Remove ' + item"><app-icon name="close" /></button>
          </mat-chip-row>
        }
      </mat-chip-grid>
      <input [matChipInputFor]="grid" matChipInputAddOnBlur [matChipInputSeparatorKeyCodes]="keys" spellcheck="false"
        [attr.aria-label]="label() + ': add'" [placeholder]="disabled() ? '' : 'Enter adds'" (matChipInputTokenEnd)="end($event)">
    </mat-form-field>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    mat-form-field { width: 100%; }
    mat-chip-row { --icon-size: 18px; }
  `,
})
export class Pieces {
  readonly label = input.required<string>();
  readonly values = input.required<string[]>();
  readonly disabled = input(false);
  readonly changed = output<string[]>();
  protected readonly keys = [ENTER];
  protected readonly items = computed(() => this.values().filter(Boolean));

  protected end(event: MatChipInputEvent) {
    if (event.value) this.changed.emit([...this.items(), event.value]);
    event.chipInput.clear();
  }

  protected remove(at: number) {
    this.changed.emit(this.items().filter((_, i) => i !== at));
  }
}

const LABEL_OPS: [LabelOp, string][] = [
  ['=', '='], ['!=', '!='], ['=~', '=~'], ['!~', '!~'], ['in', 'is one of'], ['out', 'is none of'],
];

const LINE_OPS: { value: string; form: LineForm; not: boolean; label: string }[] = ([
  ['contains', 'contains', 'does not contain'],
  ['words', 'any of the words', 'none of the words'],
  ['starts', 'starts with any of', 'does not start with any of'],
  ['regex', 'matches regex', 'does not match regex'],
] as [LineForm, string, string][]).flatMap(([form, yes, no]) => [
  { value: form, form, not: false, label: yes },
  { value: `!${form}`, form, not: true, label: no },
]);

@Component({
  selector: 'app-selector',
  imports: [Help, Icon, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, Pieces,
    SampleLine],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (selector(); as s) {
      <div class="title">
        <h4>Labels</h4>
        <app-help [tip]="hints.selectorLabels" about="Labels" />
      </div>
      @for (c of s.labels; track $index; let i = $index) {
        <div class="condition label-condition" role="group" [attr.aria-label]="'Label condition ' + (i + 1)">
          <div class="head">
            <mat-form-field class="name" subscriptSizing="dynamic" floatLabel="always">
              <mat-label>Label</mat-label>
              <input matInput spellcheck="false" [value]="c.name" [disabled]="disabled()"
                (input)="label(i, { name: $any($event.target).value.trim() })">
            </mat-form-field>
            <mat-form-field class="op" subscriptSizing="dynamic">
              <mat-select aria-label="Operator" [value]="c.op" [disabled]="disabled()" (selectionChange)="label(i, { op: $event.value })">
                @for (op of labelOps; track op[0]) { <mat-option [value]="op[0]">{{ op[1] }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <button matIconButton type="button" class="remove-condition" aria-label="Remove the label condition" [disabled]="disabled()"
              (click)="removeLabel(i)"><app-icon name="close" /></button>
          </div>
          @if (c.op === 'in' || c.op === 'out') {
            <app-pieces label="Values" [values]="c.values" [disabled]="disabled()" (changed)="label(i, { values: $event })" />
          } @else {
            <mat-form-field subscriptSizing="dynamic" floatLabel="always">
              <mat-label>{{ c.op === '=~' || c.op === '!~' ? 'Regex' : 'Value' }}</mat-label>
              <input matInput class="code" spellcheck="false" [value]="c.values[0]" [disabled]="disabled()"
                (input)="label(i, { values: [$any($event.target).value] })">
            </mat-form-field>
          }
        </div>
      }
      <div><button matButton="outlined" type="button" class="add-label" [disabled]="disabled()" (click)="addLabel()">
        Add label condition</button></div>

      <div class="title">
        <h4>Line, all must hold</h4>
        <app-help [tip]="hints.selectorLines" about="Line" />
      </div>
      @for (c of s.lines; track $index; let i = $index) {
        <div class="condition line-condition" role="group" [attr.aria-label]="'Line condition ' + (i + 1)">
          <div class="head">
            <mat-form-field class="form" subscriptSizing="dynamic">
              <mat-select aria-label="Condition" [value]="(c.not ? '!' : '') + c.form" [disabled]="disabled()"
                (selectionChange)="form(i, $event.value)">
                @for (op of lineOps; track op.value) { <mat-option [value]="op.value">{{ op.label }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <button matIconButton type="button" class="remove-condition" aria-label="Remove the line condition" [disabled]="disabled()"
              (click)="removeLine(i)"><app-icon name="close" /></button>
          </div>
          @switch (c.form) {
            @case ('words') {
              <app-pieces label="Words" [values]="c.values" [disabled]="disabled()" (changed)="line(i, { values: $event })" />
            }
            @case ('starts') {
              @for (variant of c.values; track $index; let j = $index) {
                <div class="variant">
                  <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                    <mat-label>Beginning {{ j + 1 }}</mat-label>
                    <input matInput class="code" spellcheck="false" [value]="variant" [disabled]="disabled()"
                      (input)="variantAt(i, j, $any($event.target).value)">
                  </mat-form-field>
                  <button matIconButton type="button" class="remove-variant" [attr.aria-label]="'Remove beginning ' + (j + 1)"
                    [disabled]="disabled() || c.values.length === 1" (click)="removeVariant(i, j)"><app-icon name="close" /></button>
                </div>
              }
              <div class="add-variants">
                <button matButton type="button" class="add-variant" [disabled]="disabled()" (click)="addVariant(i)">Add beginning</button>
                <button matButton type="button" class="from-sample" [disabled]="disabled()" [attr.aria-expanded]="sampling() === i"
                  (click)="sampling.set(sampling() === i ? undefined : i)">From a sample line</button>
              </div>
              @if (sampling() === i && !disabled()) { <app-sample-line (used)="useVariant(i, $event)" /> }
            }
            @default {
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>{{ c.form === 'regex' ? 'Regex' : 'Text' }}</mat-label>
                <input matInput class="code" spellcheck="false" [value]="c.values[0]" [disabled]="disabled()"
                  (input)="line(i, { values: [$any($event.target).value] })">
              </mat-form-field>
            }
          }
          @if (c.form === 'words' || c.form === 'contains') {
            <div class="toggles">
              @if (c.form === 'words') {
                <mat-slide-toggle class="whole" [checked]="c.wholeWords" [disabled]="disabled()"
                  (change)="line(i, { wholeWords: $event.checked })">whole words</mat-slide-toggle>
              }
              <mat-slide-toggle class="case" [checked]="c.ignoreCase" [disabled]="disabled()"
                (change)="line(i, { ignoreCase: $event.checked })">ignore case</mat-slide-toggle>
            </div>
          }
        </div>
      }
      <div><button matButton="outlined" type="button" class="add-line" [disabled]="disabled()" (click)="addLine()">
        Add line condition</button></div>
    } @else {
      <p class="no-builder">{{ hints.selectorNone }}</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; margin-bottom: 16px; }
    .title { display: flex; align-items: center; justify-content: space-between; }
    h4 { margin: 0; font-size: 13px; font-weight: 600; }
    .condition { display: flex; flex-direction: column; gap: 8px; padding: 8px;
      border: 1px solid var(--mat-sys-outline-variant); border-radius: 8px; }
    .head, .variant { display: flex; align-items: center; gap: 4px; }
    mat-form-field { width: 100%; min-width: 0; }
    .name { flex: 1; }
    .op { flex: 0 0 8.5em; }
    .form { flex: 1; }
    .remove-condition, .remove-variant { flex: none; --icon-size: 18px; }
    .add-variants { display: flex; flex-wrap: wrap; gap: 4px; }
    .toggles { display: flex; flex-wrap: wrap; gap: 8px 16px; }
    .no-builder { margin: 0; color: var(--mat-sys-on-surface-variant); }
  `,
})
export class SelectorBuilder {
  /** The LogQL text of the selector. */
  readonly text = input.required<string>();
  /** true: the value is not a literal. */
  readonly expression = input(false);
  readonly disabled = input(false);
  readonly changed = output<string>();
  protected readonly hints = INPUTS;
  protected readonly labelOps = LABEL_OPS;
  protected readonly lineOps = LINE_OPS;

  // The conditions stay while they give the text: a condition that is not filled in yet is not a part of it.
  protected readonly selector = linkedSignal<{ text: string; expression: boolean }, Selector | undefined>({
    source: () => ({ text: this.text(), expression: this.expression() }),
    computation: ({ text, expression }, previous) => {
      if (expression) return undefined;
      return previous?.value && writeSelector(previous.value) === text ? previous.value : parseSelector(text);
    },
  });

  /** The line condition whose sample line is open. */
  protected readonly sampling = signal<number | undefined>(undefined);

  private set(change: Partial<Selector>) {
    const next = { ...this.selector()!, ...change };
    this.selector.set(next);
    const text = writeSelector(next);
    if (text !== this.text()) this.changed.emit(text);
  }

  private labels(edit: (labels: LabelCondition[]) => LabelCondition[]) {
    this.set({ labels: edit(this.selector()!.labels) });
  }

  private lines(edit: (lines: LineCondition[]) => LineCondition[]) {
    this.set({ lines: edit(this.selector()!.lines) });
  }

  protected label(at: number, change: Partial<LabelCondition>) {
    this.labels((all) => all.map((c, i) => (i === at ? editLabel(c, change) : c)));
  }

  protected addLabel() {
    this.labels((all) => [...all, newLabel()]);
  }

  protected removeLabel(at: number) {
    this.labels((all) => all.filter((_, i) => i !== at));
  }

  protected line(at: number, change: Partial<LineCondition>) {
    this.lines((all) => all.map((c, i) => (i === at ? editLine(c, change) : c)));
  }

  /** `value` is the form, with `!` in front of its negation. */
  protected form(at: number, value: string) {
    const { form, not } = LINE_OPS.find((op) => op.value === value)!;
    this.line(at, { form, not });
  }

  protected addLine() {
    this.lines((all) => [...all, newLine()]);
  }

  protected removeLine(at: number) {
    this.sampling.set(undefined);
    this.lines((all) => all.filter((_, i) => i !== at));
  }

  private variants(at: number, edit: (values: string[]) => string[]) {
    this.line(at, { values: edit(this.selector()!.lines[at].values) });
  }

  protected variantAt(at: number, variant: number, value: string) {
    this.variants(at, (all) => all.map((v, i) => (i === variant ? value : v)));
  }

  protected addVariant(at: number) {
    this.variants(at, (all) => [...all, '']);
  }

  protected useVariant(at: number, variant: string) {
    this.sampling.set(undefined);
    this.variants(at, (all) => withVariant(all, variant));
  }

  protected removeVariant(at: number, variant: number) {
    this.variants(at, (all) => all.filter((_, i) => i !== variant));
  }
}
