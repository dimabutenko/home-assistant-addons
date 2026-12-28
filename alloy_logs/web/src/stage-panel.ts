// The side panel of a stage: a saved one in its form or text, saved at once; one that is not saved yet, or a new one, whose
// form or text goes into the pending changes.
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, output, signal,
} from '@angular/core';
import type { Signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { StageData } from './model/api.ts';
import { readableName } from './model/block.ts';
import type { Block } from './model/block.ts';
import { locate } from './model/chain.ts';
import type { Place } from './model/chain.ts';
import { BUTTONS, INPUTS } from './model/controls.ts';
import { draft } from './model/draft.ts';
import type { Added } from './model/draft.ts';
import type { Fields } from './model/edit.ts';
import { complete, startForm } from './model/settings.ts';
import type { Form } from './model/settings.ts';
import { blockId, draftStage, newOrigin, STAGES, stageWith, useOrigin, UseStage } from './model/stage.ts';
import { detached } from './model/use.ts';
import { sameForm } from './model/write.ts';
import type { Changes } from './model/write.ts';
import { Editor } from './editor.ts';
import { Expansions } from './expansions.ts';
import { BlockForm, CommentInput, TextForm } from './forms.ts';
import { Help } from './help.ts';
import { BlockFields } from './inputs.ts';
import { Operations } from './operations.ts';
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
    <div class="actions footer">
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
  imports: [CommentInput, Help, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-comment [value]="fields().comment" [disabled]="false" (changed)="set('comment', $event)" />
    <mat-card appearance="outlined" class="group">
      <div class="control">
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>Code</mat-label>
          <textarea matInput class="code code-input" wrap="off" spellcheck="false" [rows]="rows()" [value]="fields().code"
            (input)="set('code', $any($event.target).value)"></textarea>
          <app-help matSuffix [tip]="hint" about="Code" />
        </mat-form-field>
      </div>
    </mat-card>
    @if (reason()) { <p class="failure">{{ reason() }}</p> }
    <div class="actions footer">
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
/** Starts the option of a block in the list of types. */
const USE = 'use:';

/** A new stage: its type, then the form of the type, or an empty text. */
@Component({
  selector: 'app-new-stage',
  imports: [DraftForm, DraftText, Help, MatFormFieldModule, MatSelectModule, Side],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side heading="New stage" (closed)="closed.emit()">
      <div class="field">
        <div class="control">
          <mat-form-field subscriptSizing="dynamic" floatLabel="always">
            <mat-label>Type</mat-label>
            <mat-select class="stage-type" [value]="type()" [disabled]="unsaved.dirty()" (selectionChange)="type.set($event.value)">
              @for (group of groups(); track group.name) {
                <mat-optgroup [label]="group.name">
                  @for (option of group.types; track option.type) { <mat-option [value]="option.type">{{ option.name }}</mat-option> }
                </mat-optgroup>
              }
            </mat-select>
            <app-help matSuffix [tip]="typeHint" about="Type" />
          </mat-form-field>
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
  /** The blocks that can be used here: none in a slot, however deep. */
  private readonly blocks = computed(() => {
    if (this.editor.drafting()) return [];
    for (let key = this.place().parent; key !== null;) {
      const found = locate(this.editor.tree(), key);
      if (!found || found.item.slot !== undefined || (found.item.data as StageData | undefined)?.type === 'slot') return [];
      key = found.parent;
    }
    return this.editor.definitions().filter((block) => !block.error);
  });
  protected readonly groups = computed(() => [
    { name: 'Blocks', types: this.blocks().map((b) => ({ type: USE + blockId(b), name: b.title || blockId(b) })) },
    ...GROUPS.map((name) => ({
      name: name as string,
      types: Object.entries(STAGES).filter(([, d]) => d.group === name).map(([type]) => ({ type, name: readableName(type) })),
    })),
    { name: 'Code', types: [{ type: CODE, name: CODE }] },
  ].filter((group) => group.types.length));
  protected readonly type = signal('regex');
  private readonly unit = computed(() => this.editor.chain()!.unit);
  // A required block is in the form from the start.
  protected readonly fresh = computed(() =>
    (this.type() === CODE ? undefined : this.create(this.type(), this.origin(this.type(), {}))));
  protected readonly start = computed(() => this.fresh() && startForm(this.fresh()!, this.fresh()!.values()));

  /** `type` is an option of the list: a stage type, or `use:<id>` of a block. */
  private origin(type: string, values: Changes['values']) {
    return type.startsWith(USE) ? useOrigin(type.slice(USE.length)) : newOrigin(type, values, this.unit());
  }

  private create(type: string, origin: ReturnType<typeof useOrigin>) {
    return draftStage(type.startsWith(USE) ? 'use' : type, origin, this.editor.definitions());
  }

  private add(added: Added): string | undefined {
    const result = this.editor.add(this.place(), added);
    if ('reason' in result) return result.reason;
    this.added.emit(result.key);
    return undefined;
  }

  protected readonly addText = (fields: Fields) => this.add(fields);
  protected readonly addForm = (changes: Changes) => {
    const type = this.type();
    const origin = this.origin(type, changes.values);
    return this.add(draft(origin, () => this.create(type, origin), changes, this.unit()));
  };
}

@Component({
  selector: 'app-stage',
  imports: [BlockForm, DraftForm, DraftText, MatButtonModule, MatButtonToggleModule, Operations, Side, Source, TextForm, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown(); as at) {
      <app-side [heading]="at.stage.title" [where]="at.where" [hint]="at.stage.hint" (closed)="closed.emit()">
        @if (editor.operable()) {
          <app-operations head part="head" [key]="key()" (gone)="closed.emit()" (addAt)="addAt.emit($event)" />
        }
        <!-- Hidden, not removed: the form must not move under an open list on the first change. -->
        <div class="views" [class.concealed]="unsaved.dirty()">
          @if (at.added ? at.added.origin : at.stage.hasForm) {
            <mat-button-toggle-group class="view" aria-label="View" hideSingleSelectionIndicator [value]="form() ? 'form' : 'code'"
              (change)="show($event.value)">
              <mat-button-toggle value="form">{{ buttons.form.label }}</mat-button-toggle>
              <mat-button-toggle value="code">{{ buttons.source.label }}</mat-button-toggle>
            </mat-button-toggle-group>
          }
          @if (!at.added && view() === 'source' && editor.editable()) {
            <button mat-stroked-button type="button" class="edit" [appTip]="buttons.edit.hint('')" (click)="chosen.set('edit')">
              {{ buttons.edit.label }}</button>
          }
        </div>
        @if (block(); as place) {
          @if (place.error) { <p class="failure">{{ place.error }}</p> }
          @if (place.link) { <p><a class="edit-definition" [href]="place.link">Edit the definition, for all places</a></p> }
          @if (editor.operable()) {
            <button mat-stroked-button type="button" class="detach" [appTip]="buttons.detach.hint('')" [disabled]="!place.expansion"
              (click)="detach()">{{ buttons.detach.label }}</button>
            @if (refused(); as reason) { <p class="failure">{{ reason }}</p> }
          }
        }
        @if (editor.changed() && !at.added) { <p class="where">Save or discard the pending changes to edit saved text.</p> }
        @for (version of [key() + ' ' + at.version]; track version) {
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
        @if (editor.operable()) {
          <app-operations class="delete-row" part="delete" [key]="key()" (gone)="closed.emit()" />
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
  protected readonly buttons = BUTTONS;

  private readonly found = computed(() => locate(this.editor.tree(), this.key()));
  protected readonly shown = computed(() => {
    const found = this.found();
    const chain = this.editor.chain();
    const file = this.editor.file();
    if (!found || !chain || !file) return undefined;
    const { item } = found;
    const stage = stageWith(this.editor.definitions(), chain.blocks([item])[0] as StageData);
    const { added } = item;
    const data = item.data as StageData | undefined;
    if (!added) {
      return { stage, block: stage, file, data, added, start: undefined, where: `${file.name}:${data!.line}`, version: file.hash };
    }
    const block = stageWith(this.editor.definitions(), { ...stage.data, args: added.args ?? [] });
    // A block of a form is in `origin`; its nested blocks are kept beside it.
    const start: Form = { values: block.values(), children: added.children ?? startForm(block, {}).children };
    return { stage, block, file, data, added, start, where: 'new, not saved', version: `${added.comment}\n${added.code}` };
  });

  private readonly expansions = inject(Expansions);
  /** Of a place of a reusable block: its expansion, or why there is none. */
  protected readonly block = computed(() => {
    const stage = this.shown()?.stage;
    if (!(stage instanceof UseStage)) return undefined;
    const answer = this.expansions.of(this.editor.file()!.name, this.editor.chain()!.text(this.editor.tree(), this.key()));
    return {
      expansion: answer && 'stages' in answer ? answer : undefined,
      error: stage.definition?.error ?? (answer && 'error' in answer ? answer.error : undefined),
      comment: stage.data.comment,
      link: stage.definition && `#/block/${blockId(stage.definition)}`,
    };
  });
  protected readonly refused = linkedSignal<number, string | undefined>({ source: () => this.key(), computation: () => undefined });

  protected detach() {
    const { expansion, comment } = this.block()!;
    const chain = this.editor.chain()!;
    const by = detached(expansion!, expansion!.stages, comment);
    const reason = this.editor.apply(chain.replace(this.editor.tree(), this.key(), by));
    this.refused.set(reason);
    if (!reason) this.closed.emit();
  }

  protected readonly asText = linkedSignal({ source: () => this.key(), computation: () => false });
  protected readonly chosen = linkedSignal<number, 'form' | 'source' | 'edit' | undefined>(
    { source: () => this.key(), computation: () => undefined });
  protected readonly view = computed(() => {
    const chosen = this.chosen() ?? (this.shown()?.stage.hasForm ? 'form' : 'source');
    return chosen === 'edit' && !this.editor.editable() ? 'source' : chosen;
  });

  /** true: the panel shows the form, not the text. */
  protected readonly form = computed(() => {
    const added = this.shown()?.added;
    return added ? !!added.origin && !this.asText() : this.view() === 'form';
  });

  protected show(view: 'form' | 'code') {
    if (this.shown()!.added) this.asText.set(view === 'code');
    else this.chosen.set(view === 'form' ? 'form' : 'source');
  }

  protected readonly applyText = (fields: Fields) => this.editor.apply(this.editor.chain()!.edit(this.editor.tree(), this.key(), fields));
  protected readonly applyForm = (changes: Changes) => {
    const chain = this.editor.chain()!;
    const { added, stage } = this.shown()!;
    const type = stage.data.type;
    const origin = added!.origin!;
    return this.editor.apply(
      chain.edit(this.editor.tree(), this.key(), draft(origin, () => draftStage(type, origin, this.editor.definitions()), changes, chain.unit)));
  };
}
