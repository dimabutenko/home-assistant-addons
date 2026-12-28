// The inputs of any block, built from its declaration: one per field, and the same again for its nested blocks.
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import type { Block } from './model/block.ts';
import { BUTTONS, INPUTS } from './model/controls.ts';
import {
  BoolField, DecimalField, ForwardField, ListField, MapField, mapRows, NumberField, NumberListField, ReferenceField, RegexField, SelectorField,
} from './model/fields.ts';
import type { Field, Value } from './model/fields.ts';
import { newChild } from './model/settings.ts';
import type { Child, Form, SettingsType } from './model/settings.ts';
import { Data } from './data.ts';
import { Help } from './help.ts';
import { Icon } from './icon.ts';
import { ListInput } from './list-input.ts';
import { RegexEditor } from './regex-editor.ts';
import type { RegexEdit } from './regex-editor.ts';
import { SelectorEditor } from './selector-editor.ts';
import type { SelectorEdit } from './selector-editor.ts';
import { TipFor } from './tooltip.ts';

/** A row that is still empty is not part of the text. */
const join = (rows: [string, string][]) => rows.filter(([k, v]) => k || v).map(([k, v]) => `${k}=${v}`).join(', ');

/** A map as rows of a name and a value. A comma separates the pairs and `=` ends a name, so neither can be typed there. */
@Component({
  selector: 'app-map',
  imports: [Icon, MatButtonModule, MatFormFieldModule, MatInputModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (row of rows(); track $index; let i = $index) {
      <div class="map-row">
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>name</mat-label>
          <input matInput spellcheck="false" [attr.aria-label]="name() + ' name'" [value]="row[0]" [disabled]="disabled()"
            (input)="set(i, 0, $event)">
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>value</mat-label>
          <input matInput spellcheck="false" placeholder='""' [attr.aria-label]="name() + ' value'" [value]="row[1]" [disabled]="disabled()"
            (input)="set(i, 1, $event)">
        </mat-form-field>
        <button matIconButton type="button" class="remove-row" [attr.aria-label]="removeRow.label" [appTip]="removeRow.hint('')"
          [disabled]="disabled()" (click)="remove(i)"><app-icon name="close" /></button>
      </div>
    }
    <button matButton="outlined" type="button" class="add-row" [appTip]="addRow.hint('')" [disabled]="disabled()" (click)="add()">
      {{ addRow.label }}</button>
  `,
})
export class MapInput {
  readonly name = input.required<string>();
  /** `name=value` with commas between them. */
  readonly text = input.required<string>();
  readonly disabled = input(false);
  readonly changed = output<string>();
  protected readonly addRow = BUTTONS.addRow;
  protected readonly removeRow = BUTTONS.removeRow;
  // A text that did not come from these rows replaces them.
  protected readonly rows = linkedSignal<string, [string, string][]>({
    source: () => this.text(),
    computation: (text, previous) => (previous && join(previous.value) === text ? previous.value : mapRows(text)),
  });

  private change(rows: [string, string][]) {
    this.rows.set(rows);
    this.changed.emit(join(rows));
  }

  protected set(at: number, side: 0 | 1, event: Event) {
    const element = event.target as HTMLInputElement;
    element.value = element.value.replace(side ? /,/g : /[,=]/g, '');
    this.change(this.rows().map((row, i) => (i !== at ? row : side ? [row[0], element.value] : [element.value, row[1]])));
  }

  protected add() {
    this.change([...this.rows(), ['', '']]);
  }

  protected remove(at: number) {
    this.change(this.rows().filter((_, i) => i !== at));
  }
}

/** One field: the input follows the class of the field, an expression is edited as code. */
@Component({
  selector: 'app-field',
  imports: [
    Help, Icon, ListInput, MapInput, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule,
    TipFor,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'field', '[class.off]': '!!off()', '[attr.data-field]': 'field().name' },
  template: `
    <div class="control">
      @if (references(); as refs) {
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>{{ title() }}</mat-label>
          @if (forward()) {
            <mat-select multiple placeholder="none" [value]="refs.named" [disabled]="!editable()" (selectionChange)="pick($event.value)">
              @for (ref of refs.all; track ref) { <mat-option [value]="ref">{{ ref }}</mat-option> }
              @empty { <mat-option disabled>No block here can receive it.</mat-option> }
            </mat-select>
          } @else {
            <mat-select [value]="refs.named[0] ?? ''" [disabled]="!editable()" (selectionChange)="take($event.value)">
              <mat-option value="">none</mat-option>
              @for (ref of refs.all; track ref) { <mat-option [value]="ref">{{ ref }}</mat-option> }
            </mat-select>
          }
          <app-help matSuffix [tip]="hint()" [about]="field().name" />
        </mat-form-field>
      } @else if (table()) {
        <div class="map" role="group" [attr.aria-label]="field().name">
          <span class="map-title">{{ title() }}</span>
          <app-map [name]="field().name" [text]="text()" [disabled]="disabled()" (changed)="type($event)" />
        </div>
        <app-help [tip]="hint()" [about]="field().name" />
      } @else if (toggle()) {
        <mat-slide-toggle [checked]="on()" [disabled]="disabled()" (change)="choose($event.checked ? 'true' : 'false')">
          {{ title() }}</mat-slide-toggle>
        <app-help [tip]="hint()" [about]="field().name" />
      } @else if (list()) {
        <app-list [name]="field().name" [label]="title()" [hint]="hint()" [text]="text()" [disabled]="disabled()"
          (changed)="type($event)" />
      } @else if (options(); as options) {
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>{{ title() }}</mat-label>
          <mat-select [value]="value()?.text ?? field().default ?? ''" [disabled]="disabled()" (selectionChange)="choose($event.value)">
            @for (option of options; track option.value) { <mat-option [value]="option.value">{{ option.label }}</mat-option> }
          </mat-select>
          <app-help matSuffix [tip]="hint()" [about]="field().name" />
        </mat-form-field>
      } @else if (area()) {
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>{{ title() }}</mat-label>
          <textarea matInput class="code" spellcheck="false" [rows]="rows()" [value]="text()" [disabled]="disabled()"
            [placeholder]="field().multiline ? placeholder() : ''" (input)="type($any($event.target).value)"></textarea>
          @if (pencil(); as hint) {
            <button matIconButton matSuffix type="button" class="edit-regex" aria-label="Edit as blocks" [appTip]="hint"
              (click)="openEditor()"><app-icon name="edit" /></button>
          }
          <app-help matSuffix [tip]="hint()" [about]="field().name" />
        </mat-form-field>
      } @else {
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>{{ title() }}</mat-label>
          <input matInput spellcheck="false" [attr.inputmode]="inputmode()" [value]="text()" [placeholder]="placeholder()"
            [disabled]="disabled()" (input)="type($any($event.target).value)">
          @if (pencil(); as hint) {
            <button matIconButton matSuffix type="button" class="edit-regex" aria-label="Edit as blocks" [appTip]="hint"
              (click)="openEditor()"><app-icon name="edit" /></button>
          }
          <app-help matSuffix [tip]="hint()" [about]="field().name" />
        </mat-form-field>
      }
    </div>
    @if (chosen(); as meaning) { <small>{{ meaning }}</small> }
    @if (field().emptyAllowed && !off() && !references()) {
      <div class="empty-row">
        <mat-checkbox [checked]="empty()" [disabled]="!editable()" (change)="setEmpty($event.checked)">empty string</mat-checkbox>
        <app-help [tip]="emptyHint" about="empty string" />
      </div>
    }
    @if (off(); as reason) {
      <small>{{ reason }}@if (removed()) { It is removed on save. }</small>
    } @else if (problem()) {
      <small class="failure">{{ problem() }}</small>
    } @else if (warning()) {
      <small class="warning">{{ warning() }}</small>
    }
  `,
})
export class FieldInput {
  readonly field = input.required<Field>();
  /** The id of the component whose form it is. */
  readonly holder = input.required<string>();
  /** The `source` of the block, which a regex of it then reads. */
  readonly reads = input<string | undefined>(undefined);
  /** The `replace` of the block, which the editor of its `expression` puts in. */
  readonly replacement = input<string | undefined>(undefined);
  readonly value = input.required<Value | undefined>();
  /** The value as the form was opened. */
  readonly initial = input<Value | undefined>(undefined);
  /** Why the field is off. */
  readonly off = input<string | undefined>(undefined);
  readonly problem = input<string | undefined>(undefined);
  /** Why it may not work; it can be saved. */
  readonly warning = input<string | undefined>(undefined);
  readonly editable = input.required<boolean>();
  readonly changed = output<Value | undefined>();
  private readonly data = inject(Data);
  protected readonly emptyHint = INPUTS.emptyString;
  private readonly dialog = inject(MatDialog);
  private editor?: MatDialogRef<unknown, string>;

  constructor() {
    // The window belongs to this input: it goes with it.
    inject(DestroyRef).onDestroy(() => this.editor?.close());
  }

  /** The hint of the pencil, which opens the block editor; undefined: the field has none, or cannot be edited. */
  protected readonly pencil = computed(() => {
    const field = this.field();
    if (this.value()?.expression || this.disabled()) return undefined;
    if (field instanceof SelectorField) return INPUTS.editSelector;
    return field instanceof RegexField ? INPUTS.editRegex : undefined;
  });

  protected openEditor() {
    const field = this.field();
    const size = { width: '760px', maxWidth: 'calc(100vw - 16px)', maxHeight: 'calc(100dvh - 16px)' };
    if (field instanceof RegexField) {
      const { use } = field;
      const data: RegexEdit = {
        name: field.name, text: this.text(), use, reads: this.reads() || undefined,
        replacement: use === 'replace' ? this.replacement() ?? '' : undefined,
      };
      this.editor = this.dialog.open<RegexEditor, RegexEdit, string>(RegexEditor, { data, ...size });
    } else {
      this.editor = this.dialog.open<SelectorEditor, SelectorEdit, string>(SelectorEditor, { data: { text: this.text() }, ...size });
    }
    this.editor.afterClosed().subscribe((text) => {
      this.editor = undefined;
      if (text !== undefined) this.type(text);
    });
  }

  protected readonly title = computed(() =>
    (this.field().label ?? this.field().name) + (this.field().required ? ' *' : '') + (this.value()?.expression && !this.references() ? ' (expression)' : ''));
  protected readonly text = computed(() => this.value()?.text ?? '');
  protected readonly disabled = computed(() => !this.editable() || !!this.off());
  protected readonly placeholder = computed(() => (this.value() ? '""' : this.field().default ?? ''));
  private readonly meanings = computed(() => this.field().options(this.value()));
  protected readonly options = computed(() => {
    const meanings = this.meanings();
    return meanings && Object.keys(meanings).map((value) =>
      ({ value, label: value === this.field().default ? `${value} (default)` : value || 'not set' }));
  });
  /** What the chosen option means. */
  protected readonly chosen = computed(() =>
    (this.off() ? undefined : this.meanings()?.[this.value()?.text ?? this.field().default ?? '']));
  protected readonly hint = computed(() => {
    const meanings = Object.entries(this.meanings() ?? {}).filter(([, meaning]) => meaning).map(([o, meaning]) => `${o}: ${meaning}`);
    return { lines: [this.field().hint, ...meanings, ...(this.value()?.expression && !this.references() ? [INPUTS.expression] : [])] };
  });
  protected readonly area = computed(() => !!this.value()?.expression || this.field().multiline || this.text().includes('\n'));
  protected readonly rows = computed(() => this.text().split('\n').length + (this.field().multiline ? 1 : 0));
  protected readonly table = computed(() => this.field() instanceof MapField && !this.value()?.expression);
  // An expression is edited as text, whatever the class of the field.
  protected readonly toggle = computed(() => this.field() instanceof BoolField && !this.value()?.expression);
  protected readonly on = computed(() => (this.value()?.text ?? this.field().default) === 'true');
  protected readonly list = computed(() =>
    (this.field() instanceof ListField || this.field() instanceof NumberListField) && !this.value()?.expression);
  protected readonly inputmode = computed(() => {
    const field = this.field();
    return field instanceof DecimalField ? 'decimal' : field instanceof NumberField ? 'numeric' : null;
  });
  protected readonly empty = computed(() => !!this.value() && !this.value()!.expression && !this.text());
  protected readonly removed = computed(() => !!this.value() && !this.field().isDefault(this.value()!));
  protected readonly forward = computed(() => this.field() instanceof ForwardField);
  /** References are chosen, unless the expression is of another shape. */
  protected readonly references = computed(() => {
    const field = this.field();
    if (!(field instanceof ReferenceField)) return undefined;
    const value = this.value();
    const named = value ? field.refs(value.text) : [];
    // What is named already stays in the list, even if this page does not know it.
    return named && { named, all: [...new Set([...this.data.wiring().choices(this.holder(), field), ...named])] };
  });

  protected type(text: string) {
    this.changed.emit(text ? { text, expression: !!this.value()?.expression } : undefined);
  }

  protected choose(text: string) {
    const value = text ? { text, expression: false } : undefined;
    // A default chosen for an absent attribute is no change.
    this.changed.emit(!this.initial() && value && this.field().isDefault(value) ? undefined : value);
  }

  protected setEmpty(on: boolean) {
    this.changed.emit(on ? { text: '', expression: false } : undefined);
  }

  private setRefs(refs: readonly string[]) {
    this.changed.emit((this.field() as ReferenceField).valueOf(refs, this.initial()?.text));
  }

  /** The chosen receivers: those of the text keep their order, a new one goes behind them. */
  protected pick(chosen: readonly string[]) {
    const { named } = this.references()!;
    const kept = named.filter((ref) => chosen.includes(ref));
    this.setRefs(chosen.filter((ref) => !named.includes(ref))
      .reduce((refs, ref) => (this.field() as ReferenceField).plug(refs, ref), kept));
  }

  protected take(ref: string) {
    this.setRefs(ref ? [ref] : []);
  }
}

/** The inputs of the fields of a block and, the same way, of its nested blocks, which are cards of their own. */
@Component({
  selector: 'app-block-fields',
  imports: [FieldInput, Help, MatButtonModule, MatCardModule, NgTemplateOutlet, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #input let-field>
      <app-field [field]="field" [holder]="holder()" [reads]="form().values['source']?.text" [replacement]="form().values['replace']?.text"
        [value]="form().values[field.name]" [initial]="initial()?.values?.[field.name]"
        [off]="off()[field.name]" [problem]="problems()[field.name]" [warning]="warnings()[field.name]" [editable]="editable()"
        (changed)="set(field.name, $event)" />
    </ng-template>
    @if (flat()) {
      @for (field of block().fields; track field.name) {
        <ng-container *ngTemplateOutlet="input; context: { $implicit: field }" />
      }
    } @else {
      @for (group of block().groups; track group.title) {
        <mat-card appearance="outlined" class="group">
          <h3>{{ group.title }}</h3>
          @for (field of group.fields; track field.name) {
            <ng-container *ngTemplateOutlet="input; context: { $implicit: field }" />
          }
        </mat-card>
      }
    }
    @for (slot of slots(); track slot.name) {
      <section class="slot" [attr.data-slot]="slot.name">
        @for (child of slot.list; track child.key) {
          <mat-card appearance="outlined" class="group nested">
            <div class="card-head">
              <h3>{{ slot.name }}@if (slot.type.required) { * }</h3>
              <app-help [tip]="slot.type.hint" [about]="slot.name" />
              <button matButton type="button" class="remove-block" [appTip]="removeBlock.hint(slot.name)" [disabled]="!editable()"
                (click)="remove(slot.name, child.key)">{{ removeBlock.label }}</button>
            </div>
            <app-block-fields [flat]="true" [block]="child.block" [form]="child" [initial]="opened(slot.name, child.key)" [editable]="editable()"
              (formChange)="setChild(slot.name, child.key, $event)" />
          </mat-card>
        }
        @if (!slot.list.length && slot.type.required) { <small class="failure">At least one {{ slot.name }} is needed.</small> }
        @if (!slot.list.length && missing()[slot.name]) { <small class="warning">{{ missing()[slot.name] }}</small> }
        @if (slot.type.repeats || !slot.list.length) {
          <div class="add-slot">
            <button matButton="outlined" type="button" class="add-block" [appTip]="addNested.hint(slot.name)" [disabled]="!editable()"
              (click)="add(slot.name, slot.type)">Add {{ slot.name }}</button>
            @if (!slot.list.length) { <app-help [tip]="slot.type.hint" [about]="slot.name" /> }
          </div>
        }
      </section>
    }
  `,
})
export class BlockFields {
  readonly block = input.required<Block>();
  readonly form = input.required<Form>();
  /** The form as it was opened; undefined: the block is new. */
  readonly initial = input<Form | undefined>(undefined);
  /** By slot name, why a block that is not there should be. */
  readonly missing = input<Readonly<Record<string, string>>>({});
  readonly editable = input.required<boolean>();
  /** true: the fields of a nested block, in the card that holds it; else they stand in cards by their groups. */
  readonly flat = input(false);
  readonly formChange = output<Form>();
  protected readonly addNested = BUTTONS.addNested;
  protected readonly removeBlock = BUTTONS.removeBlock;

  protected readonly holder = computed(() => (this.block().data as { id?: string }).id ?? '');
  protected readonly off = computed(() => this.block().disabled(this.form().values));
  protected readonly problems = computed(() => this.block().validate(this.form().values));
  protected readonly warnings = computed(() => this.block().warnings(this.form().values));
  protected readonly slots = computed(() =>
    Object.entries(this.block().slots).map(([name, type]) => ({ name, type, list: this.form().children[name] ?? [] })));

  protected opened(slot: string, key: number): Child | undefined {
    return this.initial()?.children[slot]?.find((c) => c.key === key);
  }

  protected set(name: string, value: Value | undefined) {
    this.formChange.emit({ ...this.form(), values: { ...this.form().values, [name]: value } });
  }

  private setSlot(name: string, list: Child[]) {
    this.formChange.emit({ ...this.form(), children: { ...this.form().children, [name]: list } });
  }

  protected setChild(slot: string, key: number, next: Form) {
    this.setSlot(slot, this.form().children[slot].map((c) => (c.key === key ? { ...c, ...next } : c)));
  }

  protected remove(slot: string, key: number) {
    this.setSlot(slot, this.form().children[slot].filter((c) => c.key !== key));
  }

  protected add(slot: string, type: SettingsType) {
    this.setSlot(slot, [...this.form().children[slot] ?? [], newChild(slot, type)]);
  }
}
