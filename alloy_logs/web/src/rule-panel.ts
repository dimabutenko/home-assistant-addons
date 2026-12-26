// The side panel of a rule: a saved one in its form, saved at once; one that is not saved yet, or a new one, whose form goes
// into the pending changes.
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { NodeData } from './model/api.ts';
import { locate } from './model/chain.ts';
import type { Place } from './model/chain.ts';
import { draft, emptyOrigin, originNode } from './model/draft.ts';
import { RULE_HINT, Rule } from './model/rule.ts';
import { startForm } from './model/settings.ts';
import type { Changes } from './model/write.ts';
import { Editor } from './editor.ts';
import { BlockForm } from './forms.ts';
import { Operations } from './operations.ts';
import { Side } from './side.ts';
import { DraftForm } from './stage-panel.ts';

const create = (data: NodeData) => new Rule(data);

@Component({
  selector: 'app-new-rule',
  imports: [DraftForm, Side],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side heading="New rule" [hint]="hint" (closed)="closed.emit()">
      <app-draft-form [block]="block" [start]="start" [fresh]="true" [apply]="add" (cancelled)="closed.emit()" />
    </app-side>
  `,
})
export class NewRule {
  readonly place = input.required<Place>();
  readonly closed = output<void>();
  /** The key of the added rule. */
  readonly added = output<number>();
  private readonly editor = inject(Editor);
  protected readonly hint = RULE_HINT;
  private readonly origin = emptyOrigin('rule');
  protected readonly block = create(originNode(this.origin));
  protected readonly start = startForm(this.block, this.block.values());

  protected readonly add = (changes: Changes): string | undefined => {
    const result = this.editor.add(this.place(), draft(this.origin, create, changes, this.editor.chain()!.unit));
    if ('reason' in result) return result.reason;
    this.added.emit(result.key);
    return undefined;
  };
}

@Component({
  selector: 'app-rule',
  imports: [BlockForm, DraftForm, Operations, Side],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown(); as at) {
      <app-side [heading]="at.rule.title" [where]="at.where" [hint]="at.rule.hint" (closed)="closed.emit()">
        @if (editor.operable()) {
          <app-operations head part="head" [key]="key()" (gone)="closed.emit()" (addAt)="addAt.emit($event)"
            (copied)="copied.emit($event)" />
        }
        @if (editor.changed() && !at.added) { <p class="where">Save or discard the pending changes to edit saved text.</p> }
        @for (version of [at.version]; track version) {
          @if (at.added) {
            <app-draft-form [block]="at.rule" [start]="at.start!" [apply]="apply" (cancelled)="closed.emit()" />
          } @else {
            <app-block-form [file]="at.file" [block]="at.rule" [editable]="editor.editable()" (cancelled)="closed.emit()"
              (saved)="saved.emit($event)" (reload)="reload.emit()" />
          }
        }
        @if (editor.operable()) {
          <app-operations class="delete-row" part="delete" [key]="key()" (gone)="closed.emit()" />
        }
      </app-side>
    }
  `,
})
export class RulePanel {
  /** The key of the rule in the tree of the editor. */
  readonly key = input.required<number>();
  readonly closed = output<void>();
  /** The place for a new rule. */
  readonly addAt = output<Place>();
  /** The key of a copy of this rule. */
  readonly copied = output<number>();
  readonly saved = output<string>();
  readonly reload = output<void>();
  protected readonly editor = inject(Editor);

  protected readonly shown = computed(() => {
    const found = locate(this.editor.tree(), this.key());
    const chain = this.editor.chain();
    const file = this.editor.file();
    if (!found || !chain || !file) return undefined;
    const { item } = found;
    const rule = create(chain.blocks([item])[0]);
    const { added } = item;
    if (!added) return { rule, file, added, start: undefined, where: `${file.name}:${item.data!.line}`, version: `${file.hash}:${item.key}` };
    const start = startForm(rule, rule.values());
    return { rule, file, added, start, where: 'new, not saved', version: `${item.key}\n${added.comment}\n${added.code}` };
  });

  protected readonly apply = (changes: Changes) => {
    const chain = this.editor.chain()!;
    const origin = locate(this.editor.tree(), this.key())!.item.added!.origin!;
    return this.editor.apply(chain.edit(this.editor.tree(), this.key(), draft(origin, create, changes, chain.unit)));
  };
}
