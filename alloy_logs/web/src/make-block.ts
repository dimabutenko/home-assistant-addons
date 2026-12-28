// The panel of a new reusable block: the places like the selected stages, what differs between them as parameters, their
// own stages as slots; then the diff of the definition and of the pipeline, and one save.
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { StageData } from './model/api.ts';
import type { FileChange } from './model/change.ts';
import {
  checkBody, checkPlaces, choiceProblem, definitionText, findPlaces, idOf, lostComments, naming, propose, replaced, useText,
} from './model/make.ts';
import type { Choice, Choices, Gap, Place, Proposal } from './model/make.ts';
import { blockId } from './model/stage.ts';
import { ByteText } from './model/splice.ts';
import { Editor } from './editor.ts';
import { EditFlow } from './save.ts';
import { Side } from './side.ts';

interface Checked {
  body: string;
  /** By place of the request. */
  differences?: (string | undefined)[];
  error?: string;
}

/** The id under which the places are compared: the name of the block does not matter for it. */
const CHECK = 'new_block_check';

@Component({
  selector: 'app-make-block',
  imports: [EditFlow, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, Side],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side heading="New block" [where]="open().file.name" (closed)="closed.emit()">
      @if (lost().length) {
        <mat-card appearance="outlined" class="group make-comments">
          <h3>Comments which the save drops</h3>
          <ul>@for (comment of lost(); track $index) { <li>{{ comment }}</li> }</ul>
        </mat-card>
      }
      <app-edit-flow [changes]="changes()" [dirty]="dirty()" [invalid]="!!problem() || !ready()" (cancelled)="closed.emit()"
        (saved)="saved.emit($event)" (reload)="reload.emit()">
        <mat-card appearance="outlined" class="group">
          <div class="make-row">
            <mat-form-field subscriptSizing="dynamic">
              <mat-label>Name</mat-label>
              <input matInput class="block-title" [value]="title()" (input)="title.set($any($event.target).value)">
            </mat-form-field>
            <mat-form-field subscriptSizing="dynamic">
              <mat-label>Id, in stage.use</mat-label>
              <input matInput class="block-id" [value]="id()" (input)="typedId.set($any($event.target).value)">
            </mat-form-field>
          </div>
        </mat-card>
        <mat-card appearance="outlined" class="group places">
          <h3>Places: {{ equal().length }} of {{ rows().length }} can be replaced</h3>
          @for (row of rows(); track row.place.start) {
            <div class="make-row">
              <mat-checkbox [checked]="row.chosen" [disabled]="row.sample" (change)="choose(row.place, $event.checked)">
                {{ row.title }}</mat-checkbox>
              <small [class.failure]="row.difference">{{ row.status }}</small>
            </div>
          }
        </mat-card>
        @if (proposal().params.length) {
          <mat-card appearance="outlined" class="group params">
            <h3>Parameters: what differs between the places</h3>
            @for (param of params(); track param.id) {
              <div class="make-row">
                <mat-checkbox class="take" [checked]="param.taken" [disabled]="param.switch"
                  (change)="set(param.id, { take: $event.checked })">{{ param.switch ? 'switch' : 'parameter' }}</mat-checkbox>
                @if (param.taken) {
                  <mat-checkbox class="optional" [checked]="param.optional" [disabled]="param.fixed"
                    (change)="set(param.id, { optional: $event.checked })">optional</mat-checkbox>
                  <mat-form-field subscriptSizing="dynamic">
                    <mat-label>Name</mat-label>
                    <input matInput class="param-name" [value]="param.name" (input)="set(param.id, { name: $any($event.target).value })">
                  </mat-form-field>
                  <mat-form-field subscriptSizing="dynamic">
                    <mat-label>Label</mat-label>
                    <input matInput class="param-label" [value]="param.label" (input)="set(param.id, { label: $any($event.target).value })">
                  </mat-form-field>
                }
                <small>{{ param.shown }}</small>
              </div>
            }
          </mat-card>
        }
        @if (slots().length) {
          <mat-card appearance="outlined" class="group slots">
            <h3>Own stages of some places</h3>
            @for (slot of slots(); track slot.id) {
              <div class="make-row">
                <mat-checkbox [checked]="slot.name !== undefined" (change)="setSlot(slot.id, $event.checked ? slot.offered : undefined)">
                  keep them in a slot</mat-checkbox>
                @if (slot.name !== undefined) {
                  <mat-form-field subscriptSizing="dynamic">
                    <mat-label>Slot</mat-label>
                    <input matInput class="slot-name" [value]="slot.name" (input)="setSlot(slot.id, $any($event.target).value)">
                  </mat-form-field>
                }
                <small>{{ slot.where }}</small>
              </div>
            }
          </mat-card>
        }
        @if (problem(); as reason) { <p class="failure">{{ reason }}</p> }
        @if (checked()?.error; as error) { <p class="failure">{{ error }}</p> }
      </app-edit-flow>
    </app-side>
  `,
})
export class MakeBlock {
  /** The positions of the selected stages. */
  readonly selected = input.required<number[]>();
  readonly closed = output<void>();
  readonly saved = output<string>();
  readonly reload = output<void>();
  private readonly editor = inject(Editor);

  /** The files as they were when the panel was opened: their hashes belong to the texts that are changed. */
  protected readonly open = computed(() => {
    const selected = this.selected();
    return untracked(() => {
      const file = this.editor.file()!;
      const source = new ByteText(file.source);
      const found = findPlaces(this.editor.opened()!.block.data.stages as StageData[], selected, (from, to) => source.text(from, to));
      return { file, found, unit: this.editor.chain()!.unit, taken: this.editor.definitions().map(blockId) };
    });
  });

  protected readonly title = signal('');
  protected readonly typedId = signal<string | undefined>(undefined);
  protected readonly id = computed(() => this.typedId() ?? idOf(this.title()));
  private readonly wanted = signal<Record<string, Choice>>({});
  private readonly slotNames = signal<Record<string, string>>({});
  /** By position, the places which the user took out. */
  private readonly excluded = signal(new Set<number>());
  protected readonly dirty = computed(() => !!this.title() || this.excluded().size > 0
    || Object.keys(this.wanted()).length > 0 || Object.keys(this.slotNames()).length > 0);

  private readonly places = computed(() => this.open().found.places.filter((p) => !this.excluded().has(p.start)));
  protected readonly proposal = computed<Proposal>(() => propose(this.open().found.sample, this.places(), this.wanted()));
  private readonly choices = computed<Choices>(() => ({ title: this.title(), params: this.wanted(), slots: this.slotNames() }));
  private readonly uses = computed(() => {
    const { found, unit } = this.open();
    const places = this.places();
    return places.map((_, i) => useText(this.id(), found.sample, places, i, this.proposal(), this.choices(), unit));
  });
  private readonly definition = computed(() =>
    definitionText(this.open().found.sample, this.proposal(), this.choices(), this.open().unit));

  private readonly request = computed(() => {
    const { file } = this.open();
    const uses = this.uses().map((use) => use.replace(/^stage\.use "[^\n]*" \{/, `stage.use "${CHECK}" {`));
    return { places: this.places(), body: checkBody(CHECK, this.definition(), file.name, uses) };
  });
  private readonly answer = signal<Checked | undefined>(undefined);
  /** Of the current request; undefined while it is asked. */
  protected readonly checked = computed(() => (this.answer()?.body === this.request().body ? this.answer() : undefined));

  constructor() {
    effect(() => {
      const { places, body } = this.request();
      void this.check(places, body);
    });
  }

  private async check(places: readonly Place[], body: string) {
    let answer: Checked;
    try {
      const response = await fetch('api/expand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const json = await response.json().catch(() => ({}));
      const file = this.open().file.name;
      answer = response.ok ? { body, differences: checkPlaces(json.files[file], places) }
        : { body, error: json.error ?? `HTTP ${response.status}` };
    } catch (e) {
      answer = { body, error: (e as Error).message };
    }
    // A later request may have been answered first.
    if (this.request().body === body) this.answer.set(answer);
  }

  protected readonly rows = computed(() => {
    const { found } = this.open();
    const differences = this.checked()?.differences;
    const places = this.places();
    return found.places.map((place) => {
      const at = places.indexOf(place);
      const attribute = place.nodes[0].attrs[0]?.literals[0];
      const difference = at < 0 ? undefined : differences?.[at];
      return {
        place, difference,
        sample: place === found.sample,
        chosen: at >= 0,
        title: `line ${place.line}: ${place.nodes[0].name}${attribute ? ` ${place.text.slice(attribute.start, attribute.end)}` : ''}`
          + (place.nodes.length > 1 ? ` and ${place.nodes.length - 1} more` : ''),
        status: at < 0 ? 'left as it is' : !differences ? 'comparing…' : difference ?? (place === found.sample ? 'the sample' : 'equal'),
      };
    });
  });
  protected readonly equal = computed(() => this.rows().filter((row) => row.chosen && this.checked()?.differences && !row.difference));
  protected readonly ready = computed(() => this.equal().length > 0);

  protected readonly params = computed(() => this.proposal().params.map((param) => {
    const values = [...new Set(param.values.filter((v) => v !== undefined))];
    const missing = param.values.length - param.values.filter((v) => v !== undefined).length;
    return {
      ...param, ...naming(param, this.choices()),
      // A stage which some places lack keeps its condition; an empty or false value would remove one.
      fixed: param.switch || param.values.includes(undefined) || param.values.some((v) => v === 'false' || v === '""' || v === '``'),
      shown: param.switch ? `The stage is missing in ${missing} of ${param.values.length} places.`
        : values.slice(0, 4).join('  ·  ') + (values.length > 4 ? `  · and ${values.length - 4} more` : ''),
    };
  }));

  protected readonly slots = computed(() => {
    const { found } = this.open();
    const names = this.slotNames();
    return this.proposal().gaps.map((gap: Gap) => ({
      id: gap.id, offered: gap.name, name: names[gap.id],
      where: `${gap.index ? 'After' : 'Before'} stage ${gap.index || 1}${gap.parent ? ` inside ${gap.parent.name}` : ''}`
        + ` of ${found.sample.nodes.length > 1 || gap.parent ? 'the block' : 'the sample'}.`,
    }));
  });

  protected readonly problem = computed(() => choiceProblem(this.id(), this.open().taken, this.proposal(), this.choices()));

  private readonly replaceable = computed(() => {
    const places = this.places();
    const differences = this.checked()?.differences;
    return places.flatMap((place, i) => (differences && !differences[i] ? [{ place, use: this.uses()[i] }] : []));
  });
  protected readonly lost = computed(() => this.replaceable()
    .flatMap(({ place }) => lostComments(this.open().found.sample, place, this.proposal(), this.choices())
      .map((comment) => `line ${place.line}: ${comment}`)));
  protected readonly changes = computed<FileChange[]>(() => {
    const { file } = this.open();
    const done = this.replaceable();
    // The definition first: the files are written in this order.
    return [
      { name: `blocks/${this.id()}.stages`, content: this.definition() },
      { name: file.name, before: file, content: replaced(file.source, done.map((d) => d.place), done.map((d) => d.use)) },
    ];
  });

  protected set(id: string, choice: Choice) {
    this.wanted.update((all) => ({ ...all, [id]: { ...all[id], ...choice } }));
  }

  protected setSlot(id: string, name: string | undefined) {
    this.slotNames.update((all) => {
      const next = { ...all };
      if (name === undefined) delete next[id];
      else next[id] = name;
      return next;
    });
  }

  protected choose(place: Place, chosen: boolean) {
    this.excluded.update((set) => {
      const next = new Set(set);
      if (chosen) next.delete(place.start);
      else next.add(place.start);
      return next;
    });
  }
}
