// The side panel that adds a block: first its type, then the label, the form of that type and, for rules, the source that
// is to use them; then one diff of all files and one save.
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { CREATABLE } from './model/component.ts';
import type { Page } from './model/component.ts';
import { INPUTS } from './model/controls.ts';
import { NewComponent } from './model/create.ts';
import { KINDS } from './model/kinds.ts';
import { complete } from './model/settings.ts';
import { sameForm } from './model/write.ts';
import type { Form } from './model/settings.ts';
import { Data } from './data.ts';
import { CommentInput } from './forms.ts';
import { ICONS } from './graph.ts';
import { Help } from './help.ts';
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
  imports: [BlockFields, CommentInput, EditFlow, Help, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-edit-flow [changes]="changes()" [dirty]="dirty()" [invalid]="invalid()" (cancelled)="cancelled.emit()"
      (saved)="saved.emit({ files: $event, id: component().id(label()), page: component().block.page })" (reload)="reload.emit()">
      <mat-card appearance="outlined" class="group">
        <div class="control">
          <mat-form-field subscriptSizing="dynamic" floatLabel="always">
            <mat-label>label *</mat-label>
            <input matInput class="label-input" spellcheck="false" [value]="label()" (input)="label.set($any($event.target).value)">
            <app-help matSuffix [tip]="labelHint" about="label" />
          </mat-form-field>
        </div>
        @if (problem()) { <small class="failure">{{ problem() }}</small> }
      </mat-card>
      <app-comment [value]="comment()" [disabled]="false" (changed)="comment.set($event)" />
      <app-block-fields [block]="component().block" [form]="form()" [missing]="component().block.missing" [editable]="true"
        (formChange)="form.set($event)" />
      @if (sources().length) {
        <mat-card appearance="outlined" class="group used-by">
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
              <app-help matSuffix [tip]="usedByHint" about="Used by the source" />
            </mat-form-field>
          </div>
          @if (source(); as chosen) {
            @if (chosen.from) { <small>{{ chosen.from }} will be disconnected from {{ chosen.id }}. The block itself stays.</small> }
          }
        </mat-card>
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
  imports: [CreateForm, MatCardModule, MatListModule, Side, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side [heading]="chosen() ? 'New ' + chosen()!.block.title : 'Add block'" [where]="chosen()?.name ?? 'Choose the type.'"
      [hint]="chosen()?.block?.hint" (closed)="closed.emit()">
      @if (chosen(); as component) {
        <app-create [component]="component" (cancelled)="chosen.set(undefined)" (saved)="saved.emit($event)" (reload)="reload.emit()" />
      } @else {
        @for (kind of kinds; track kind.kind) {
          <mat-card appearance="outlined" class="group types kind-{{ kind.kind }}">
            <h3>{{ kind.title }}</h3>
            <mat-action-list>
              @for (type of kind.types; track type.name) {
                <button mat-list-item type="button" class="type-item" [appTip]="type.block.hint" (click)="chosen.set(type)">
                  <span matListItemIcon class="badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons[kind.kind]" /></svg></span>
                  <span matListItemTitle>{{ type.block.title }}</span>
                  <span matListItemLine class="name">{{ type.name }}</span>
                </button>
              }
            </mat-action-list>
          </mat-card>
        }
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
  private readonly types = CREATABLE.map((name) => new NewComponent(name, this.base));
  protected readonly kinds = Object.entries(KINDS)
    .map(([kind, title]) => ({ kind, title, types: this.types.filter((type) => type.block.kind === kind) }))
    .filter((kind) => kind.types.length);
  protected readonly icons = ICONS;
  protected readonly chosen = signal<NewComponent | undefined>(undefined);
}
