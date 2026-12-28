// The flow of every change: the inputs, then the diff of the files, then the only Save button.
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { changed, saveBody, sizeProblem } from './model/change.ts';
import type { FileChange } from './model/change.ts';
import { BUTTONS } from './model/controls.ts';
import { fromFile } from './model/definition.ts';
import { diffLines } from './model/diff.ts';
import { BlockDraft } from './block-draft.ts';
import { Editor } from './editor.ts';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

interface Failure {
  status: number;
  message: string;
}

/** The diff and Save. What is projected stands behind Save. */
@Component({
  selector: 'app-review',
  imports: [MatButtonModule, MatCardModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (file of files(); track file.name) {
      <mat-card appearance="outlined" class="group file">
        <h3>{{ file.name }}{{ file.note }}</h3>
        <pre class="diff">@for (line of file.lines; track $index) {<span [class]="line.kind">{{ line.text }}</span>}</pre>
      </mat-card>
    }
    @if (tooLarge(); as problem) { <p class="failure">{{ problem }}</p> }
    @if (failure(); as f) { <pre class="failure">{{ f.message }}</pre> }
    <div class="actions footer">
      <button mat-flat-button type="button" class="save" [appTip]="hint" [disabled]="busy() || !ready() || !!tooLarge()"
        (click)="save()">{{ busy() ? 'Saving…' : label }}</button>
      <ng-content />
      @if (failure()?.status === 409) {
        <button mat-stroked-button type="button" class="reload" (click)="reload.emit()">Discard and reload</button>
      }
    </div>
  `,
})
export class Review {
  readonly changes = input.required<FileChange[]>();
  readonly ready = input.required<boolean>();
  /** The names of the saved files. */
  readonly saved = output<string>();
  readonly reload = output<void>();
  readonly busy = signal(false);
  protected readonly failure = signal<Failure | undefined>(undefined);
  protected readonly label = BUTTONS.save.label;
  protected readonly hint = BUTTONS.save.hint('');
  protected readonly tooLarge = computed(() => sizeProblem(this.changes()));
  protected readonly files = computed(() => this.changes().filter(changed).map(({ name, before, content }) => ({
    name,
    note: !before ? ' (new file)' : content === undefined ? ' (the file is removed)' : '',
    lines: diffLines(before?.source ?? '', content ?? '').map((l) => ({
      kind: l.kind === '+' ? 'add' : l.kind === '-' ? 'del' : l.kind === '@' ? 'hunk' : '',
      text: (l.kind === '@' ? `@@ ${l.text}` : l.kind + l.text) + '\n',
    })),
  })));

  protected async save() {
    const changes = this.changes();
    this.busy.set(true);
    this.failure.set(undefined);
    try {
      const response = await fetch('api/file', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: saveBody(changes) });
      if (response.ok) return this.saved.emit(changes.filter(changed).map((c) => c.name).join(', '));
      const body = await response.json().catch(() => ({}));
      this.failure.set({ status: response.status, message: body.error ?? `HTTP ${response.status}` });
    } catch (e) {
      this.failure.set({ status: 0, message: `The result is unknown, reload the page to see the current files.\n${(e as Error).message}` });
    }
    this.busy.set(false);
  }
}

/** The inputs that are projected, then the review: the same for a text and for a form. */
@Component({
  selector: 'app-edit-flow',
  imports: [MatButtonModule, Review, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Hidden during the review, so Back finds the input as it was. -->
    <div [hidden]="review()"><ng-content /></div>
    @if (editable()) {
      @if (toDraft()) {
        @if (refused(); as reason) { <pre class="failure">{{ reason }}</pre> }
        <div class="actions footer">
          <button mat-flat-button type="button" class="apply" [appTip]="applyHint" [disabled]="!ready() || draft.busy()"
            (click)="apply()">{{ applyLabel }}</button>
          <button mat-button type="button" class="cancel" (click)="cancelled.emit()">{{ cancel() }}</button>
        </div>
      } @else if (review()) {
        <app-review #step [changes]="changes()" [ready]="ready()" (saved)="saved.emit($event)" (reload)="reload.emit()">
          <button mat-stroked-button type="button" class="back" [disabled]="step.busy()" (click)="review.set(false)">Back</button>
          <button mat-button type="button" class="cancel" [disabled]="step.busy()" (click)="cancelled.emit()">{{ cancel() }}</button>
        </app-review>
      } @else {
        @if (tooLarge(); as problem) { <p class="failure">{{ problem }}</p> }
        <div class="actions footer">
          <button mat-flat-button type="button" class="review" [appTip]="reviewHint" [disabled]="!ready()" (click)="review.set(true)">
            {{ reviewLabel }}</button>
          <button mat-button type="button" class="cancel" (click)="cancelled.emit()">{{ cancel() }}</button>
        </div>
      }
    }
  `,
})
export class EditFlow {
  readonly changes = input.required<FileChange[]>();
  readonly dirty = input.required<boolean>();
  /** true: something must be corrected before the changes can be saved. */
  readonly invalid = input.required<boolean>();
  /** false: the inputs are only shown. */
  readonly editable = input(true);
  readonly cancelled = output<void>();
  readonly saved = output<string>();
  readonly reload = output<void>();
  protected readonly review = signal(false);
  protected readonly tooLarge = computed(() => sizeProblem(this.changes()));
  protected readonly ready = computed(() => this.changes().some(changed) && !this.invalid() && !this.tooLarge());
  protected readonly cancel = computed(() => (this.dirty() ? 'Discard' : 'Cancel'));
  protected readonly reviewLabel = BUTTONS.review.label;
  protected readonly reviewHint = BUTTONS.review.hint('');

  // On the page of a definition a form changes its text; the review and the save are those of the page.
  private readonly editor = inject(Editor);
  protected readonly draft = inject(BlockDraft);
  protected readonly toDraft = computed(() => this.editor.drafting()
    && this.changes().length === 1 && this.changes()[0].name === this.editor.componentId());
  protected readonly applyLabel = BUTTONS.apply.label;
  protected readonly applyHint = BUTTONS.apply.hint('');
  protected readonly refused = signal<string | undefined>(undefined);

  protected async apply() {
    const [{ name, content }] = this.changes();
    const reason = await this.draft.apply(name, fromFile(content!));
    this.refused.set(reason);
    if (!reason) this.cancelled.emit();
  }

  constructor() {
    const unsaved = inject(Unsaved);
    effect(() => unsaved.dirty.set(this.dirty()));
    inject(DestroyRef).onDestroy(() => unsaved.dirty.set(false));
  }
}
