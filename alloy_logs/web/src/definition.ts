// The page of a definition of a reusable block, above the list of its stages: its parameters, its places and the changes;
// and the review of them, which saves the definition and the places at once, or removes the definition.
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import type { Signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { saveBody } from './model/change.ts';
import type { FileChange } from './model/change.ts';
import { BUTTONS } from './model/controls.ts';
import {
  addParam, headerParams, holds, placeChanges, removeParam, rewritten, usesOf, written,
} from './model/definition.ts';
import type { Use } from './model/definition.ts';
import { diffLines } from './model/diff.ts';
import { indentUnit } from './model/lines.ts';
import { blockId, stageWith, UseStage } from './model/stage.ts';
import { ByteText } from './model/splice.ts';
import { expandBody, placeError, readExpansion } from './model/use.ts';
import { BlockDraft } from './block-draft.ts';
import { Data } from './data.ts';
import { Editor } from './editor.ts';
import { Review } from './save.ts';
import { Side } from './side.ts';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

const place = ({ file, data, component }: Use) => `${file.name}:${data.line}, loki.process "${component}"`;

@Component({
  selector: 'app-definition',
  imports: [MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'definition' },
  template: `
    @if (block(); as at) {
      @if (at.error) { <p class="failure">{{ at.error }}</p> }
      @if (!draft.free(name())) { <p class="failure">Save or discard the changes of the other block first.</p> }
      @if (refused(); as reason) { <p class="failure">{{ reason }}</p> }
      @if (changed()) {
        <div class="actions">
          <button mat-flat-button type="button" class="review-block" [appTip]="buttons.review.hint('')"
            [disabled]="locked() || !!at.error" (click)="review.emit()">{{ buttons.review.label }}</button>
          <button mat-stroked-button type="button" class="undo" [appTip]="buttons.undo.hint('')" [disabled]="locked()"
            (click)="draft.undo()">{{ buttons.undo.label }}</button>
          <button mat-button type="button" class="discard" [appTip]="buttons.discardAll.hint('')" [disabled]="locked()"
            (click)="draft.discard()">{{ buttons.discardAll.label }}</button>
        </div>
      }
      <mat-card appearance="outlined" class="group params">
        <h3>Parameters</h3>
        @for (param of params(); track param.name) {
          <div class="make-row">
            <b>{{ param.name }}</b>
            <mat-form-field subscriptSizing="dynamic">
              <mat-label>Label</mat-label>
              <input matInput class="param-label" [value]="param.label" [disabled]="locked()"
                (change)="relabel(param.name, $any($event.target).value)">
            </mat-form-field>
            <small>{{ param.kind }}</small>
            <button mat-button type="button" class="remove-param" [disabled]="locked()" (click)="ask(param.name)">Remove</button>
          </div>
          @if (removing() === param.name) {
            <div class="make-row">
              @if (param.held) {
                <mat-form-field subscriptSizing="dynamic">
                  <mat-label>Value which stays in the definition</mat-label>
                  <input matInput class="stays" [value]="stays()" (input)="stays.set($any($event.target).value)">
                </mat-form-field>
              } @else { <small>Its stages stay, without the condition.</small> }
              <button mat-stroked-button type="button" class="remove-confirm" [disabled]="locked() || (param.held && !stays())"
                (click)="remove(param.name, param.held)">Remove {{ param.name }}</button>
              <button mat-button type="button" (click)="removing.set(undefined)">Cancel</button>
            </div>
          }
        }
        <div class="make-row">
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>New parameter</mat-label>
            <input matInput class="new-param" [value]="newName()" (input)="newName.set($any($event.target).value)">
          </mat-form-field>
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>Label</mat-label>
            <input matInput class="new-label" [value]="newLabel()" (input)="newLabel.set($any($event.target).value)">
          </mat-form-field>
          <button mat-stroked-button type="button" class="add-param" [disabled]="locked() || !nameFree()" (click)="add()">Add</button>
        </div>
        <p><small>{{ how }}</small></p>
      </mat-card>
      <mat-card appearance="outlined" class="group places">
        <h3>Places: {{ uses().length }}</h3>
        <ul>
          @for (use of uses(); track $index) {
            <li><a [href]="'#/process/loki.process.' + use.component">{{ use.where }}</a> <small>{{ use.summary }}</small></li>
          }
        </ul>
      </mat-card>
      <div class="actions">
        <button mat-stroked-button type="button" class="delete-block" [disabled]="locked() || changed()" (click)="removal.emit()">
          Delete the block</button>
      </div>
      <h3>Stages of the definition</h3>
    }
  `,
})
export class Definition {
  /** `blocks/<id>.stages`. */
  readonly name = input.required<string>();
  readonly review = output<void>();
  readonly removal = output<void>();
  protected readonly buttons = BUTTONS;
  protected readonly how = 'A stage takes a value where a string is "${name}". A stage with the comment line "if: name" is there only '
    + 'when the place gives the parameter.';
  protected readonly draft = inject(BlockDraft);
  private readonly data = inject(Data);
  private readonly editor = inject(Editor);
  private readonly unsaved = inject(Unsaved);

  protected readonly block = computed(() => this.draft.current(this.name()));
  protected readonly changed = computed(() => this.draft.changed() === this.name());
  protected readonly locked = computed(() => !this.editor.operable());
  protected readonly refused = linkedSignal<string, string | undefined>({ source: this.name, computation: () => undefined });

  private readonly found = computed(() => {
    const pipeline = this.data.pipeline();
    return pipeline ? usesOf(pipeline, blockId(this.block()!)) : [];
  });
  protected readonly uses = computed(() => this.found().map((use) => {
    const stage = stageWith([this.block()!], use.data) as UseStage;
    return { where: place(use), component: use.component, summary: stage.summary() };
  }));

  protected readonly params = computed(() => {
    const block = this.block()!;
    return headerParams(block.source).map((param) => {
      const known = block.params.find((p) => p.name === param.name);
      return {
        ...param, held: holds(block.source, param.name),
        kind: !known ? '' : known.switch ? 'switch' : known.required ? 'required' : 'optional',
      };
    });
  });

  protected readonly newName = signal('');
  protected readonly newLabel = signal('');
  protected readonly nameFree = computed(() => /^[A-Za-z_]\w*$/.test(this.newName())
    && !this.params().some((p) => p.name === this.newName()));

  protected readonly removing = linkedSignal<string, string | undefined>({ source: this.name, computation: () => undefined });
  protected readonly stays = signal('');

  private async apply(text: string) {
    const reason = await this.draft.apply(this.name(), text);
    this.refused.set(reason);
    return !reason;
  }

  protected async add() {
    if (await this.apply(addParam(this.block()!.source, this.newName(), this.newLabel().trim()))) {
      this.newName.set('');
      this.newLabel.set('');
    }
  }

  protected relabel(name: string, label: string) {
    const line = new RegExp(`^([ \\t]*//[ \\t]*param:[ \\t]*${name})(?=\\s).*?(\\r?)$`, 'm');
    void this.apply(this.block()!.source.replace(line, (_, head: string, cr: string) => `${head} ${label.trim()}`.trimEnd() + cr));
  }

  /** The value which most places give is offered to stay. */
  protected ask(name: string) {
    const values = this.found().flatMap((use) => use.data.args.filter((a) => a.name === name).map((a) => a.raw));
    const count = (value: string) => values.filter((v) => v === value).length;
    this.stays.set([...values].sort((a, b) => count(b) - count(a))[0] ?? '');
    this.removing.set(name);
  }

  protected async remove(name: string, held: boolean) {
    if (await this.apply(removeParam(this.block()!.source, name, held ? written(this.stays()) : '""'))) {
      this.removing.set(undefined);
    }
  }
}

interface Asked {
  key: string;
  /** By file, the config Alloy runs now and after the save. */
  diffs?: { name: string; lines: { kind: string; text: string }[] }[];
  /** For a removal: the text which takes the place of each stage.use. */
  texts?: string[];
  error?: string;
}

async function expand(body: string): Promise<{ files: Record<string, string>; stages: never }> {
  const response = await fetch('api/expand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json.error ?? `HTTP ${response.status}`);
  return json;
}

@Component({
  selector: 'app-definition-review',
  imports: [MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, Review, Side],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side [heading]="remove() ? 'Delete the block' : 'Changes of the block'" [where]="name()" (closed)="closed.emit()">
      @if (remove()) { <p>Every place gets the stages of the block in its text, then the definition is removed.</p> }
      @if (missing().length) {
        <mat-card appearance="outlined" class="group values">
          <h3>Values of the new required parameters</h3>
          @for (param of missing(); track param.name) {
            <mat-form-field subscriptSizing="dynamic" class="for-all">
              <mat-label>{{ param.label || param.name }}, for every place</mat-label>
              <input matInput [value]="values()[param.name] ?? ''" (input)="set(param.name, $any($event.target).value)">
            </mat-form-field>
            @for (at of param.places; track at.key) {
              <mat-form-field subscriptSizing="dynamic" class="for-one">
                <mat-label>{{ at.where }}</mat-label>
                <input matInput [placeholder]="values()[param.name] ?? ''" [value]="values()[at.key] ?? ''"
                  (input)="set(at.key, $any($event.target).value)">
              </mat-form-field>
            }
          }
        </mat-card>
      }
      @if (empty()) { <p class="failure">Give a value to every place.</p> }
      @if (asked()?.error; as error) { <p class="failure">{{ error }}</p> }
      @if (asked()?.diffs; as diffs) {
        <h3>Stages which Alloy runs</h3>
        @for (file of diffs; track file.name) {
          <mat-card appearance="outlined" class="group file expanded">
            <h3>{{ file.name }}</h3>
            <pre class="diff">@for (line of file.lines; track $index) {<span [class]="line.kind">{{ line.text }}</span>}</pre>
          </mat-card>
        } @empty { <p class="same">They stay the same.</p> }
        <h3>Files</h3>
        <app-review #step [changes]="changes()" [ready]="true" (saved)="saved.emit($event)" (reload)="reload.emit()">
          <button mat-button type="button" class="cancel" [disabled]="step.busy()" (click)="closed.emit()">Cancel</button>
        </app-review>
      } @else {
        @if (!asked()?.error && !empty()) { <p>Comparing…</p> }
        <div class="actions footer"><button mat-button type="button" class="cancel" (click)="closed.emit()">Cancel</button></div>
      }
    </app-side>
  `,
})
export class DefinitionReview {
  readonly name = input.required<string>();
  readonly remove = input.required<boolean>();
  readonly closed = output<void>();
  readonly saved = output<string>();
  readonly reload = output<void>();
  private readonly data = inject(Data);
  private readonly draft = inject(BlockDraft);

  /** By parameter, or by parameter and place. */
  protected readonly values = signal<Record<string, string>>({});

  /** The definition and the places as they were when the panel was opened: their hashes belong to the texts. */
  private readonly open = computed(() => {
    const name = this.name();
    return untracked(() => {
      const block = this.draft.current(name)!;
      return { block, base: this.draft.base(name)!, uses: usesOf(this.data.pipeline()!, blockId(block)) };
    });
  });

  private readonly declared = computed(() => headerParams(this.open().block.source).map((p) => p.name));

  protected readonly missing = computed(() => {
    const { block, uses } = this.open();
    if (this.remove()) return [];
    return block.params.filter((p) => p.required).flatMap((param) => {
      const places = uses.flatMap((use, i) => (use.data.args.some((a) => a.name === param.name) ? []
        : [{ key: `${param.name} ${i}`, where: `${use.file.name}:${use.data.line}, ${use.component}`, index: i }]));
      return places.length ? [{ ...param, places }] : [];
    });
  });

  protected set(key: string, value: string) {
    this.values.update((all) => ({ ...all, [key]: value }));
  }

  private value(name: string, index: number) {
    return (this.values()[`${name} ${index}`] || this.values()[name] || '').trim();
  }

  protected readonly empty = computed(() =>
    this.missing().some((param) => param.places.some((at) => !this.value(param.name, at.index))));

  /** The files with the places of a change: without the removed parameters and with the new values. */
  private readonly rewrittenPlaces = computed(() => {
    const { uses } = this.open();
    const texts = uses.map((use, i) => {
      const removed = new Set(use.data.args.map((a) => a.name).filter((n) => !this.declared().includes(n)));
      const added = this.missing().filter((param) => param.places.some((at) => at.index === i))
        .map((param): [string, string] => [param.name, written(this.value(param.name, i))]);
      if (!removed.size && !added.length) return undefined;
      const unit = indentUnit(use.file.source.match(/[^\n]*\n/g) ?? []);
      return rewritten(use.file, use.data, removed, added, unit);
    });
    const changed = uses.flatMap((use, i) => (texts[i] === undefined ? [] : [{ use, text: texts[i] }]));
    return placeChanges(changed.map((c) => c.use), changed.map((c) => c.text));
  });

  protected readonly changes = computed<FileChange[]>(() => {
    const { block, base, uses } = this.open();
    const before = { name: base.name, hash: base.hash, source: base.source, components: [] };
    // The files are written in this order: no place may name a definition which is gone.
    if (this.remove()) {
      const texts = this.asked()?.texts;
      return texts ? [...placeChanges(uses, texts), { name: base.name, before }] : [];
    }
    return [{ name: base.name, before, content: block.source }, ...this.rewrittenPlaces()];
  });

  private readonly request = computed<string | undefined>(() => (this.remove() || this.empty() ? undefined : saveBody(this.changes())));
  private readonly key = computed<string | undefined>(() => (this.remove() ? 'remove' : this.request()));
  private readonly answer = signal<Asked | undefined>(undefined);
  protected readonly asked: Signal<Asked | undefined> = computed(() => (this.answer()?.key === this.key() ? this.answer() : undefined));

  constructor() {
    effect(() => {
      const key = this.key();
      if (key !== undefined) untracked(() => void this.ask(key));
    });
    const unsaved = inject(Unsaved);
    effect(() => unsaved.dirty.set(Object.values(this.values()).some((v) => v)));
    inject(DestroyRef).onDestroy(() => unsaved.dirty.set(false));
  }

  private async ask(key: string) {
    let answer: Asked;
    try {
      const { uses, base } = this.open();
      let body = key;
      let texts: string[] | undefined;
      if (this.remove()) {
        texts = await Promise.all(uses.map(async (use) => {
          const text = new ByteText(use.file.source).text(use.data.start, use.data.end).replace(/\r\n/g, '\n');
          try {
            return readExpansion(await expand(expandBody(use.file.name, text)), use.file.name).text;
          } catch (e) {
            throw new Error(`${place(use)}: ${placeError((e as Error).message, use.file.name)}`);
          }
        }));
        const before = { name: base.name, hash: base.hash, source: base.source, components: [] };
        body = saveBody([...placeChanges(uses, texts), { name: base.name, before }]);
      }
      const [now, then] = await Promise.all([expand(JSON.stringify({ files: [] })), expand(body)]);
      const diffs = Object.keys(then.files).sort().flatMap((name) => {
        const lines = diffLines(now.files[name] ?? '', then.files[name]).map((l) => ({
          kind: l.kind === '+' ? 'add' : l.kind === '-' ? 'del' : l.kind === '@' ? 'hunk' : '',
          text: (l.kind === '@' ? `@@ ${l.text}` : l.kind + l.text) + '\n',
        }));
        return now.files[name] === then.files[name] ? [] : [{ name, lines }];
      });
      answer = { key, diffs, texts };
    } catch (e) {
      answer = { key, error: (e as Error).message };
    }
    // A later request may have been answered first.
    if (this.key() === key) this.answer.set(answer);
  }
}
