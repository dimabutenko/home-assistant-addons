// The two ways to change a saved component: the form of its declaration, or its comment and code as text. The page makes a
// new one for another file version, so the inputs of each start from what its inputs held when it was made.
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { FileData } from './model/api.ts';
import type { Block } from './model/block.ts';
import { INPUTS } from './model/controls.ts';
import { openElement } from './model/edit.ts';
import type { Element } from './model/edit.ts';
import { complete, formOf } from './model/settings.ts';
import { sameForm, writeBlock } from './model/write.ts';
import { Help } from './help.ts';
import { BlockFields } from './inputs.ts';
import { EditFlow } from './save.ts';

/** The `//` lines above an element. */
@Component({
  selector: 'app-comment',
  imports: [Help, MatCardModule, MatFormFieldModule, MatInputModule, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'field' },
  template: `
    <ng-template #input>
      <div class="control">
        <mat-form-field subscriptSizing="dynamic" floatLabel="always">
          <mat-label>Comment</mat-label>
          <textarea matInput class="comment-input" [rows]="rows()" [value]="value()" [disabled]="disabled()"
            (input)="changed.emit($any($event.target).value)"></textarea>
        </mat-form-field>
        <app-help [tip]="hint" about="Comment" />
      </div>
    </ng-template>
    @if (card()) {
      <mat-card appearance="outlined" class="group"><ng-container *ngTemplateOutlet="input" /></mat-card>
    } @else { <ng-container *ngTemplateOutlet="input" /> }
  `,
})
export class CommentInput {
  readonly value = input.required<string>();
  readonly disabled = input.required<boolean>();
  readonly card = input(false);
  readonly changed = output<string>();
  protected readonly hint = INPUTS.comment;
  protected readonly rows = computed(() => Math.max(2, this.value().split('\n').length));
}

@Component({
  selector: 'app-block-form',
  imports: [BlockFields, CommentInput, EditFlow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-edit-flow [changes]="changes()" [dirty]="dirty()" [invalid]="invalid()" [editable]="editable()"
      (cancelled)="cancelled.emit()" (saved)="saved.emit($event)" (reload)="reload.emit()">
      <app-comment [value]="comment()" [disabled]="!editable() || !commentEditable()" [card]="cards()" (changed)="comment.set($event)" />
      <app-block-fields [block]="block()" [form]="form()" [initial]="initial()" [missing]="block().missing ?? {}" [editable]="editable()"
        [cards]="cards()" (formChange)="form.set($event)" />
    </app-edit-flow>
  `,
})
export class BlockForm {
  readonly file = input.required<FileData>();
  /** A component says which of its absent blocks should be there. */
  readonly block = input.required<Block & { readonly missing?: Readonly<Record<string, string>> }>();
  readonly editable = input.required<boolean>();
  readonly cards = input(false);
  readonly cancelled = output<void>();
  readonly saved = output<string>();
  readonly reload = output<void>();

  protected readonly initial = computed(() => formOf(this.block()));
  protected readonly form = linkedSignal(() => this.initial());
  protected readonly comment = linkedSignal(() => this.block().data.comment);
  protected readonly commentEditable = computed(() => openElement(this.file().source, this.block().data).commentEditable);
  protected readonly dirty = computed(() => this.comment() !== this.block().data.comment || !sameForm(this.initial(), this.form()));
  protected readonly invalid = computed(() => !complete(this.block(), this.form()));
  protected readonly changes = computed(() => {
    const { values, children } = this.form();
    const content = writeBlock(this.file().source, this.block(), { comment: this.comment(), values, children });
    return [{ name: this.file().name, before: this.file(), content }];
  });
}

@Component({
  selector: 'app-text-form',
  imports: [CommentInput, EditFlow, Help, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-edit-flow [changes]="changes()" [dirty]="dirty()" [invalid]="fields().code.trim() === ''"
      (cancelled)="cancelled.emit()" (saved)="saved.emit($event)" (reload)="reload.emit()">
      <app-comment [value]="fields().comment" [disabled]="!draft().commentEditable" (changed)="set('comment', $event)" />
      <div class="field">
        <div class="control">
          <mat-form-field subscriptSizing="dynamic" floatLabel="always">
            <mat-label>Code</mat-label>
            <textarea matInput class="code code-input" wrap="off" spellcheck="false" [rows]="rows()" [value]="fields().code"
              (input)="set('code', $any($event.target).value)"></textarea>
          </mat-form-field>
          <app-help [tip]="hint" about="Code" />
        </div>
      </div>
    </app-edit-flow>
  `,
})
export class TextForm {
  readonly file = input.required<FileData>();
  readonly element = input.required<Element>();
  readonly cancelled = output<void>();
  readonly saved = output<string>();
  readonly reload = output<void>();
  protected readonly hint = INPUTS.code;

  protected readonly draft = computed(() => openElement(this.file().source, this.element()));
  protected readonly fields = linkedSignal(() => this.draft().fields);
  protected readonly rows = computed(() => Math.min(30, this.fields().code.split('\n').length + 2));
  protected readonly dirty = computed(() =>
    this.fields().comment !== this.draft().fields.comment || this.fields().code !== this.draft().fields.code);
  protected readonly changes = computed(() =>
    [{ name: this.file().name, before: this.file(), content: this.draft().build(this.fields()) }]);

  protected set(name: 'comment' | 'code', value: string) {
    this.fields.update((f) => ({ ...f, [name]: value }));
  }
}
