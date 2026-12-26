// The side panel that adds a block: first its type, then the label, the form of that type and, for rules, the source that
// is to use them; then one diff of all files and one save.
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CREATABLE } from '../../ui/src/model/component.ts';
import type { Page } from '../../ui/src/model/component.ts';
import { INPUTS } from '../../ui/src/model/controls.ts';
import { NewComponent } from '../../ui/src/model/create.ts';
import { complete } from '../../ui/src/model/settings.ts';
import { sameForm } from '../../ui/src/model/write.ts';
import type { Form } from '../../ui/src/model/settings.ts';
import { Data } from './data.ts';
import { CommentInput } from './forms.ts';
import { BlockFields } from './inputs.ts';
import { EditFlow } from './save.ts';
import { Side } from './side.ts';
import { TipFor } from './tooltip.ts';

export interface Created {
  /** The names of the saved files. */
  files: string;
  id: string;
  page: Page | undefined;
}

@Component({
  selector: 'app-create',
  imports: [BlockFields, CommentInput, EditFlow, MatFormFieldModule, MatInputModule, MatSelectModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-edit-flow [changes]="changes()" [dirty]="dirty()" [invalid]="invalid()" (cancelled)="cancelled.emit()"
      (saved)="saved.emit({ files: $event, id: component().id(label()), page: component().block.page })" (reload)="reload.emit()">
      <div class="field">
        <div class="control">
          <mat-form-field subscriptSizing="dynamic" floatLabel="always">
            <mat-label>label *</mat-label>
            <input matInput class="label-input" spellcheck="false" [value]="label()" (input)="label.set($any($event.target).value)">
          </mat-form-field>
          <button type="button" class="hint" [appTip]="labelHint" aria-label="Hint: label">?</button>
        </div>
        @if (problem()) { <small class="failure">{{ problem() }}</small> }
      </div>
      <app-comment [value]="comment()" [disabled]="false" (changed)="comment.set($event)" />
      <app-block-fields [block]="component().block" [form]="form()" [missing]="component().block.missing" [editable]="true"
        (formChange)="form.set($event)" />
      @if (sources().length) {
        <div class="field used-by">
          <div class="control">
            <mat-form-field subscriptSizing="dynamic" floatLabel="always">
              <mat-label>Used by the source</mat-label>
              <mat-select [value]="sourceId()" (selectionChange)="sourceId.set($event.value)">
                <mat-option value="">none: not connected</mat-option>
                @for (source of sources(); track source.id) {
                  <mat-option [value]="source.id" [disabled]="!!source.blocked">
                    {{ source.blocked ? source.id + ' (' + source.blocked + ')' : source.id }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <button type="button" class="hint" [appTip]="usedByHint" aria-label="Hint: Used by the source">?</button>
          </div>
          @if (source(); as chosen) {
            @if (chosen.from) { <small>{{ chosen.from }} will be disconnected from {{ chosen.id }}. The block itself stays.</small> }
          }
        </div>
      }
    </app-edit-flow>
  `,
})
export class CreateForm {
  readonly component = input.required<NewComponent>();
  readonly cancelled = output<void>();
  readonly saved = output<Created>();
  readonly reload = output<void>();
  protected readonly labelHint = INPUTS.label;
  protected readonly usedByHint = INPUTS.usedBy;

  protected readonly label = linkedSignal({ source: () => this.component(), computation: () => '' });
  protected readonly sourceId = linkedSignal({ source: () => this.component(), computation: () => '' });
  protected readonly comment = linkedSignal({ source: () => this.component(), computation: () => '' });
  private readonly start = computed<Form>(() => this.component().block.initial!);
  protected readonly form = linkedSignal(() => this.start());
  protected readonly sources = computed(() => this.component().sources());
  protected readonly source = computed(() => this.sources().find((s) => s.id === this.sourceId()));
  protected readonly problem = computed(() => this.component().labelProblem(this.label()));
  protected readonly dirty = computed(() =>
    !!this.label() || !!this.sourceId() || !!this.comment() || !sameForm(this.start(), this.form()));
  protected readonly invalid = computed(() => !!this.problem() || !complete(this.component().block, this.form()));
  protected readonly changes = computed(() => {
    if (this.problem()) return [];
    const { values, children } = this.form();
    return this.component().changes(this.label(), { comment: this.comment(), values, children }, this.sourceId());
  });
}

@Component({
  selector: 'app-add',
  imports: [CreateForm, Side, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side [heading]="chosen() ? 'New ' + chosen()!.block.title : 'Add block'" [where]="chosen()?.name ?? 'Choose the type.'"
      [hint]="chosen()?.block?.hint" (closed)="closed.emit()">
      @if (chosen(); as component) {
        <app-create [component]="component" (cancelled)="chosen.set(undefined)" (saved)="saved.emit($event)" (reload)="reload.emit()" />
      } @else {
        <div class="types">
          @for (type of types; track type.name) {
            <button type="button" class="type-tile kind-{{ type.block.kind }}" [appTip]="type.block.hint" (click)="chosen.set(type)">
              <strong>{{ type.block.title }}</strong><span>{{ type.name }}</span>
            </button>
          }
        </div>
      }
    </app-side>
  `,
})
export class AddBlock {
  readonly closed = output<void>();
  readonly saved = output<Created>();
  readonly reload = output<void>();
  // The files as they were when the panel was opened: their hashes belong to the texts that are changed.
  private readonly base = inject(Data).pipeline()!.files;
  protected readonly types = CREATABLE.map((name) => new NewComponent(name, this.base));
  protected readonly chosen = signal<NewComponent | undefined>(undefined);
}
