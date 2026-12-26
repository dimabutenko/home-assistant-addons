// The side panel of a stage: a saved one in its form or text, saved at once; one that is not saved yet, or a new one, whose
// form or text goes into the pending changes; and the operations on the chain.
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, output, signal,
} from '@angular/core';
import type { Signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { StageData } from '../../ui/src/model/api.ts';
import { readableName } from '../../ui/src/model/block.ts';
import type { Block } from '../../ui/src/model/block.ts';
import { locate } from '../../ui/src/model/chain.ts';
import type { Place, Result } from '../../ui/src/model/chain.ts';
import { BUTTONS, INPUTS } from '../../ui/src/model/controls.ts';
import type { Control } from '../../ui/src/model/controls.ts';
import { draft } from '../../ui/src/model/draft.ts';
import type { Added } from '../../ui/src/model/draft.ts';
import type { Fields } from '../../ui/src/model/edit.ts';
import { complete, startForm } from '../../ui/src/model/settings.ts';
import type { Form } from '../../ui/src/model/settings.ts';
import { createStage, draftStage, newOrigin, STAGES } from '../../ui/src/model/stage.ts';
import { sameForm } from '../../ui/src/model/write.ts';
import type { Changes } from '../../ui/src/model/write.ts';
import { Editor } from './editor.ts';
import { BlockForm, CommentInput, TextForm } from './forms.ts';
import { BlockFields } from './inputs.ts';
import { Source } from './panel.ts';
import { Side } from './side.ts';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

/** Tells the page that the input of this component is unsaved. */
function holds(dirty: Signal<boolean>) {
  const unsaved = inject(Unsaved);
  effect(() => unsaved.dirty.set(dirty()));
  inject(DestroyRef).onDestroy(() => unsaved.dirty.set(false));
}

/** The form of a stage that is not saved yet. */
@Component({
  selector: 'app-draft-form',
  imports: [BlockFields, CommentInput, MatButtonModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-comment [value]="comment()" [disabled]="false" (changed)="comment.set($event)" />
    <app-block-fields [block]="block()" [form]="form()" [initial]="fresh() ? undefined : start()" [editable]="true"
      (formChange)="form.set($event)" />
    @if (reason()) { <p class="failure">{{ reason() }}</p> }
    <div class="actions">
      <button mat-flat-button type="button" class="apply" [appTip]="control().hint('')" [disabled]="invalid() || (!fresh() && !dirty())"
        (click)="reason.set(apply()({ comment: comment(), values: form().values, children: form().children }))">
        {{ control().label }}</button>
      <button mat-button type="button" class="cancel" (click)="cancelled.emit()">{{ dirty() ? 'Discard' : 'Cancel' }}</button>
    </div>
  `,
})
export class DraftForm {
  readonly block = input.required<Block>();
  readonly start = input.required<Form>();
  /** true: the stage is not in the pending changes yet. */
  readonly fresh = input(false);
  /** Returns why it cannot be done. */
  readonly apply = input.required<(changes: Changes) => string | undefined>();
  readonly cancelled = output<void>();

  protected readonly form = linkedSignal(() => this.start());
  protected readonly comment = linkedSignal(() => this.block().data.comment);
  protected readonly dirty = computed(() => this.comment() !== this.block().data.comment || !sameForm(this.start(), this.form()));
  protected readonly invalid = computed(() => !complete(this.block(), this.form()));
  protected readonly control = computed(() => (this.fresh() ? BUTTONS.add : BUTTONS.apply));
  protected readonly reason = signal<string | undefined>(undefined);

  constructor() {
    holds(this.dirty);
  }
}

/** The text of a stage that is not saved yet; absent: an empty one. */
@Component({
  selector: 'app-draft-text',
  imports: [CommentInput, MatButtonModule, MatFormFieldModule, MatInputModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-comment [value]="fields().comment" [disabled]="false" (changed)="set('comment', $event)" />
    <div class="field">
      <div class="control">
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>Code</mat-label>
          <textarea matInput class="code code-input" wrap="off" spellcheck="false" [rows]="rows()" [value]="fields().code"
            (input)="set('code', $any($event.target).value)"></textarea>
        </mat-form-field>
        <button type="button" class="hint" [appTip]="hint" aria-label="Hint: Code">?</button>
      </div>
    </div>
    @if (reason()) { <p class="failure">{{ reason() }}</p> }
    <div class="actions">
      <button mat-flat-button type="button" class="apply" [appTip]="control().hint('')"
        [disabled]="!fields().code.trim() || (!!value() && !dirty())" (click)="reason.set(apply()(fields()))">{{ control().label }}</button>
      <button mat-button type="button" class="cancel" (click)="cancelled.emit()">{{ dirty() ? 'Discard' : 'Cancel' }}</button>
    </div>
  `,
})
export class DraftText {
  readonly value = input<Fields | undefined>(undefined);
  readonly apply = input.required<(fields: Fields) => string | undefined>();
  readonly cancelled = output<void>();
  protected readonly hint = INPUTS.code;

  private readonly start = computed<Fields>(() => this.value() ?? { comment: '', code: '' });
  protected readonly fields = linkedSignal(() => this.start());
  protected readonly rows = computed(() => Math.min(30, this.fields().code.split('\n').length + 2));
  protected readonly dirty = computed(() =>
    this.fields().comment !== this.start().comment || this.fields().code !== this.start().code);
  protected readonly control = computed(() => (this.value() ? BUTTONS.apply : BUTTONS.add));
  protected readonly reason = signal<string | undefined>(undefined);

  constructor() {
    holds(this.dirty);
  }

  protected set(name: 'comment' | 'code', value: string) {
    this.fields.update((f) => ({ ...f, [name]: value }));
  }
}

const GROUPS = ['Parse', 'Change', 'Labels', 'Filter', 'Metrics'] as const;
const CODE = 'empty';

/** A new stage: its type, then the form of the type, or an empty text. */
@Component({
  selector: 'app-new-stage',
  imports: [DraftForm, DraftText, MatFormFieldModule, MatSelectModule, Side, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side heading="New stage" (closed)="closed.emit()">
      <div class="field">
        <div class="control">
          <mat-form-field subscriptSizing="dynamic" floatLabel="always">
            <mat-label>Type</mat-label>
            <mat-select class="stage-type" [value]="type()" [disabled]="unsaved.dirty()" (selectionChange)="type.set($event.value)">
              @for (group of groups; track group.name) {
                <mat-optgroup [label]="group.name">
                  @for (option of group.types; track option.type) { <mat-option [value]="option.type">{{ option.name }}</mat-option> }
                </mat-optgroup>
              }
            </mat-select>
          </mat-form-field>
          <button type="button" class="hint" [appTip]="typeHint" aria-label="Hint: Type">?</button>
        </div>
        @if (fresh(); as stage) { <small>{{ stage.hint }}</small> }
      </div>
      @for (chosen of [type()]; track chosen) {
        @if (fresh(); as stage) {
          <app-draft-form [block]="stage" [start]="start()!" [fresh]="true" [apply]="addForm" (cancelled)="closed.emit()" />
        } @else {
          <app-draft-text [apply]="addText" (cancelled)="closed.emit()" />
        }
      }
    </app-side>
  `,
})
export class NewStage {
  readonly place = input.required<Place>();
  readonly closed = output<void>();
  /** The key of the added stage. */
  readonly added = output<number>();
  private readonly editor = inject(Editor);
  protected readonly unsaved = inject(Unsaved);
  protected readonly typeHint = INPUTS.stageType;
  protected readonly groups = [
    ...GROUPS.map((name) => ({
      name: name as string,
      types: Object.entries(STAGES).filter(([, d]) => d.group === name).map(([type]) => ({ type, name: readableName(type) })),
    })),
    { name: 'Code', types: [{ type: CODE, name: CODE }] },
  ];
  protected readonly type = signal('regex');
  private readonly unit = computed(() => this.editor.chain()!.unit);
  // A required block is in the form from the start.
  protected readonly fresh = computed(() =>
    (this.type() === CODE ? undefined : draftStage(this.type(), newOrigin(this.type(), {}, this.unit()))));
  protected readonly start = computed(() => this.fresh() && startForm(this.fresh()!, this.fresh()!.values()));

  private add(added: Added): string | undefined {
    const result = this.editor.add(this.place(), added);
    if ('reason' in result) return result.reason;
    this.added.emit(result.key);
    return undefined;
  }

  protected readonly addText = (fields: Fields) => this.add(fields);
  protected readonly addForm = (changes: Changes) => {
    const type = this.type();
    const origin = newOrigin(type, changes.values, this.unit());
    return this.add(draft(origin, () => draftStage(type, origin), changes, this.unit()));
  };
}

interface Operation {
  control: Control;
  /** undefined: there is nothing to do. */
  result?: Result;
  run: () => void;
}

@Component({
  selector: 'app-stage',
  imports: [BlockForm, DraftForm, DraftText, MatButtonModule, Side, Source, TextForm, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown(); as at) {
      <app-side [heading]="at.stage.title" [where]="at.where" [hint]="at.stage.hint" (closed)="closed.emit()">
        @if (!unsaved.dirty()) {
          <div class="actions">
            @if (at.added) {
              @if (at.added.origin && !asText()) {
                <button mat-stroked-button type="button" class="source" [appTip]="source.hint('')" (click)="asText.set(true)">
                  {{ source.label }}</button>
              }
            } @else if (view() === 'source') {
              @if (at.stage.hasForm) {
                <button mat-stroked-button type="button" class="settings" [appTip]="settings.hint('')" (click)="chosen.set('form')">
                  {{ settings.label }}</button>
              }
              @if (editor.editable()) {
                <button mat-stroked-button type="button" class="edit" [appTip]="edit.hint('')" (click)="chosen.set('edit')">
                  {{ edit.label }}</button>
              }
            } @else if (view() === 'form') {
              <button mat-stroked-button type="button" class="source" [appTip]="source.hint('')" (click)="chosen.set('source')">
                {{ source.label }}</button>
            }
          </div>
        }
        @if (editor.changed() && !at.added) { <p class="where">Save or discard the pending changes to edit saved text.</p> }
        @if (editor.operable()) {
          <div class="actions operations">
            @for (operation of operations(); track operation.control.label) {
              <button mat-stroked-button type="button" [appTip]="operation.control.hint('stage')"
                [disabled]="!operation.result || !!$any(operation.result).reason" (click)="operation.run()">
                {{ operation.control.label }}</button>
            }
          </div>
          @for (reason of reasons(); track reason) { <p class="failure">{{ reason }}</p> }
        }
        @for (version of [at.version]; track version) {
          @if (at.added; as added) {
            @if (added.origin && !asText()) {
              <app-draft-form [block]="at.block" [start]="at.start!" [apply]="applyForm" (cancelled)="closed.emit()" />
            } @else {
              <app-draft-text [value]="added" [apply]="applyText" (cancelled)="closed.emit()" />
            }
          } @else {
            @switch (view()) {
              @case ('form') {
                <app-block-form [file]="at.file" [block]="at.stage" [editable]="editor.editable()" (cancelled)="closed.emit()"
                  (saved)="saved.emit($event)" (reload)="reload.emit()" />
              }
              @case ('edit') {
                <app-text-form [file]="at.file" [element]="at.data!" (cancelled)="chosen.set('source')" (saved)="saved.emit($event)"
                  (reload)="reload.emit()" />
              }
              @default {
                @if (at.data!.comment) { <p class="comment">{{ at.data!.comment }}</p> }
                <app-source [raw]="at.data!.raw" />
              }
            }
          }
        }
      </app-side>
    }
  `,
})
export class StagePanel {
  /** The key of the stage in the tree of the editor. */
  readonly key = input.required<number>();
  readonly closed = output<void>();
  /** The place for a new stage. */
  readonly addAt = output<Place>();
  readonly saved = output<string>();
  readonly reload = output<void>();
  protected readonly editor = inject(Editor);
  protected readonly unsaved = inject(Unsaved);
  protected readonly source = BUTTONS.source;
  protected readonly settings = BUTTONS.settings;
  protected readonly edit = BUTTONS.edit;

  private readonly found = computed(() => locate(this.editor.tree(), this.key()));
  protected readonly shown = computed(() => {
    const found = this.found();
    const chain = this.editor.chain();
    const file = this.editor.file();
    if (!found || !chain || !file) return undefined;
    const { item } = found;
    const stage = createStage(chain.blocks([item])[0] as StageData);
    const { added } = item;
    const data = item.data as StageData | undefined;
    if (!added) {
      return { stage, block: stage, file, data, added, start: undefined, where: `${file.name}:${data!.line}`, version: file.hash };
    }
    const block = createStage({ ...stage.data, args: added.args ?? [] });
    // A block of a form is in `origin`; its nested blocks are kept beside it.
    const start: Form = { values: block.values(), children: added.children ?? startForm(block, {}).children };
    return { stage, block, file, data, added, start, where: 'new, not saved', version: `${added.comment}\n${added.code}` };
  });

  protected readonly asText = linkedSignal({ source: () => this.key(), computation: () => false });
  protected readonly chosen = linkedSignal<number, 'form' | 'source' | 'edit' | undefined>(
    { source: () => this.key(), computation: () => undefined });
  protected readonly view = computed(() => {
    const chosen = this.chosen() ?? (this.shown()?.stage.hasForm ? 'form' : 'source');
    return chosen === 'edit' && !this.editor.editable() ? 'source' : chosen;
  });

  protected readonly operations = computed<Operation[]>(() => {
    const found = this.found();
    const chain = this.editor.chain();
    if (!found || !chain) return [];
    const tree = this.editor.tree();
    const { item, parent, index, siblings } = found;
    const key = item.key;
    const run = (result: Result) => () => {
      this.editor.apply(result);
      if ('tree' in result && !locate(result.tree, key)) this.closed.emit();
    };
    const move = (control: Control, to: number, side: Place['side']): Operation => {
      const result = to < 0 || to >= siblings.length ? undefined : chain.move(tree, key, { parent, index: to, side });
      return { control, result, run: run(result!) };
    };
    const add = (control: Control, place: Place): Operation =>
      ({ control, result: chain.add(tree, place, { comment: '', code: 'stage {}' }), run: () => this.addAt.emit(place) });
    const removal = chain.remove(tree, key);
    return [
      move(BUTTONS.moveUp, index - 1, 'before'),
      move(BUTTONS.moveDown, index + 1, 'after'),
      add(BUTTONS.addBefore, { parent, index, side: 'before' }),
      add(BUTTONS.addAfter, { parent, index: index + 1, side: 'after' }),
      ...(item.data && chain.kind.holds(item.data)
        ? [add(BUTTONS.addInside, { parent: key, index: item.children.length, side: 'after' })] : []),
      { control: BUTTONS.remove, result: removal, run: run(removal) },
    ];
  });
  protected readonly reasons = computed(() =>
    [...new Set(this.operations().flatMap(({ result }) => (result && 'reason' in result ? [result.reason] : [])))]);

  protected readonly applyText = (fields: Fields) => this.editor.apply(this.editor.chain()!.edit(this.editor.tree(), this.key(), fields));
  protected readonly applyForm = (changes: Changes) => {
    const chain = this.editor.chain()!;
    const { added, stage } = this.shown()!;
    const type = stage.data.type;
    const origin = added!.origin!;
    return this.editor.apply(
      chain.edit(this.editor.tree(), this.key(), draft(origin, () => draftStage(type, origin), changes, chain.unit)));
  };
}
