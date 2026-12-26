// The window that builds and edits a regex as a chain of blocks (ARCHITECTURE.md, "Block editor"). The blocks and the
// text of the result are the same regex: a change of one is seen in the other, and what is not touched keeps its text.
import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, Injector, linkedSignal, signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { editBlock, looseDots, parseRegex, writeRegex } from './model/regex.ts';
import type { Block, Regex, RunSet } from './model/regex.ts';
import {
  addOr, addPicked, blockAt, captured, chainAt, describe, freeName, hidden, insert, move, remove, removeVariant, replace, RUNS, search, setCapture, show,
} from './model/regex-edit.ts';
import type { Offer, Path } from './model/regex-edit.ts';
import type { RegexUse } from './model/fields.ts';
import { Icon } from './icon.ts';
import { MatchLines } from './match-lines.ts';

export interface RegexEdit {
  /** The name of the field. */
  name: string;
  text: string;
  use: RegexUse;
  /** The extracted value the stage reads instead of the line. */
  reads?: string;
  /** The `replace` of stage.replace; '': the matched groups are removed. */
  replacement?: string;
}

const COUNTS = [
  { value: '', label: 'once' }, { value: '?', label: 'optional' }, { value: '+', label: 'one or more' },
  { value: '*', label: 'any number, or none' }, { value: '{', label: 'a number of times' },
];
const BOUNDS = /^(\d+)(,\d*)?$/;
/** The signs that stand for invisible characters, each with what it is. */
const SIGNS = [['⏎', 'new line'], ['⇥', 'tab'], ['␍', 'carriage return'], ['␛', 'escape']];
const lines = (text: string) => text.split('\n').filter(Boolean);

/** Closes with the new text; nothing: the field is left as it is. */
@Component({
  selector: 'app-regex-editor',
  imports: [
    Icon, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule,
    MatchLines, NgTemplateOutlet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Regex of {{ data.name }}</h2>
    <mat-dialog-content>
      @if (data.use === 'rule') { <p class="note">It has to match the whole value.</p> }
      @if (blocks(); as regex) {
        <mat-slide-toggle class="ignore-case" [checked]="regex.ignoreCase" (change)="ignoreCase($event.checked)">
          ignore case</mat-slide-toggle>
        <div class="chains" role="group" aria-label="Blocks, left to right">
          <ng-container *ngTemplateOutlet="alternatives; context: { $implicit: regex.variants, at: [] }" />
        </div>
      } @else {
        <p class="note raw-reason">No blocks for this expression: {{ reason() }}. Edit the text below.</p>
      }

      @if (adding(); as at) {
        <section class="panel offers" aria-label="Add a block">
          <div class="head">
            <h3>Add a block</h3>
            <button matIconButton type="button" aria-label="Close the list of blocks" (click)="closeList()"><app-icon name="close" /></button>
          </div>
          <mat-form-field subscriptSizing="dynamic" floatLabel="always">
            <mat-label>Search</mat-label>
            <input matInput class="search" spellcheck="false" [value]="wanted()" (input)="wanted.set($any($event.target).value)"
              (keydown.enter)="found()[0] && add(found()[0])">
          </mat-form-field>
          <div class="list">
            @for (offer of found(); track offer.name) {
              <button type="button" class="offer" (click)="add(offer)"><b>{{ offer.name }}</b><small>{{ offer.hint }}</small></button>
            } @empty { <p class="note">No block like this.</p> }
          </div>
        </section>
      } @else if (block(); as block) {
        <section class="panel settings" aria-label="Selected block">
          <h3>{{ label(block).kind }}</h3>
          @switch (block.type) {
            @case ('text') {
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>Text</mat-label>
                <input matInput #input class="value" spellcheck="false" [value]="show(block.text)" (input)="edit({ text: hidden(input.value) })">
              </mat-form-field>
              <div class="signs">
                @for (sign of signs; track sign[0]) {
                  <button matButton="outlined" type="button" [attr.aria-label]="'Add ' + sign[1]"
                    (click)="edit({ text: block.text + hidden(sign[0]) })">{{ sign[0] }} {{ sign[1] }}</button>
                }
              </div>
            }
            @case ('run') {
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>Characters</mat-label>
                <mat-select class="set" [value]="block.set" (selectionChange)="kind($event.value)">
                  @for (run of runs; track run[0]) { <mat-option [value]="run[0]">{{ run[1] }}</mat-option> }
                </mat-select>
              </mat-form-field>
              @if (block.set === 'chars' || block.set === 'except') {
                <mat-form-field floatLabel="always">
                  <mat-label>{{ block.set === 'chars' ? 'One of these' : 'None of these' }}</mat-label>
                  <input matInput class="value" spellcheck="false" [value]="block.chars" (input)="edit({ chars: $any($event.target).value })">
                  <mat-hint>As in brackets: a-z, \\s is a space, \\] is a bracket.</mat-hint>
                </mat-form-field>
              }
            }
            @case ('words') {
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>Words, one per line</mat-label>
                <textarea matInput class="value" spellcheck="false" [rows]="block.words.length + 1" [value]="words(block.words)"
                  (input)="setWords($any($event.target).value)"></textarea>
              </mat-form-field>
            }
            @case ('exception') {
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>Names end with, one per line</mat-label>
                <textarea matInput class="value" spellcheck="false" [rows]="block.words.length + 1" [value]="words(block.words)"
                  (input)="setWords($any($event.target).value)"></textarea>
              </mat-form-field>
            }
            @case ('not-start') {
              <mat-form-field floatLabel="always">
                <mat-label>Characters</mat-label>
                <input matInput class="value" spellcheck="false" [value]="block.chars" (input)="edit({ chars: $any($event.target).value })">
                <mat-hint>As in brackets: \\s is a space, \\] is a bracket.</mat-hint>
              </mat-form-field>
            }
            @case ('date') {
              <mat-slide-toggle [checked]="block.date" (change)="edit({ date: $event.checked })">with the date</mat-slide-toggle>
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>Fraction of a second</mat-label>
                <mat-select [value]="block.fraction || 'none'" (selectionChange)="edit({ fraction: $event.value === 'none' ? '' : $event.value })">
                  <mat-option value="none">none</mat-option>
                  <mat-option value="{3}">three digits</mat-option>
                  <mat-option value="+">any number of digits</mat-option>
                </mat-select>
              </mat-form-field>
            }
          }
          @if (count() !== undefined) {
            <mat-form-field subscriptSizing="dynamic" floatLabel="always">
              <mat-label>How many</mat-label>
              <mat-select class="count" [value]="times().choice" (selectionChange)="setCount($event.value)">
                @for (option of counts; track option.value) { <mat-option [value]="option.value">{{ option.label }}</mat-option> }
              </mat-select>
            </mat-form-field>
            @if (times().choice === '{') {
              <mat-form-field floatLabel="always">
                <mat-label>Number of times</mat-label>
                <input matInput class="bounds" spellcheck="false" [value]="times().bounds" (input)="setBounds($any($event.target).value)">
                <mat-hint>3, or 2,5, or 2, for two or more.</mat-hint>
              </mat-form-field>
            }
            @if (times().choice) {
              <mat-slide-toggle [checked]="times().lazy" (change)="setLazy($event.checked)">as few as possible</mat-slide-toggle>
            }
          }
          @if (capturable()) {
            <mat-slide-toggle class="capture" [checked]="captured(block)" (change)="capture($event.checked ? newName() : null)">
              capture</mat-slide-toggle>
            @if (name() !== null) {
              <mat-form-field subscriptSizing="dynamic" floatLabel="always">
                <mat-label>Name of the captured value</mat-label>
                <input matInput #named class="name" spellcheck="false" [placeholder]="data.use === 'extract' ? 'without a name nothing is extracted' : 'without a name'" [value]="name()"
                  (input)="capture(named.value = named.value.replace(notWord, ''))">
              </mat-form-field>
            }
          }
          @if (loose()) {
            <p class="warning">This dot matches any character, not only a dot.</p>
            <button matButton="outlined" type="button" class="real-dot" (click)="realDot()">Make it a real dot</button>
          }
          <div class="operations">
            <button matButton="outlined" type="button" class="earlier" disabledInteractive [disabled]="!index()" (click)="shift(-1)">
              Move left</button>
            <button matButton="outlined" type="button" class="later" disabledInteractive [disabled]="index() === last()" (click)="shift(1)">
              Move right</button>
            <button matButton="outlined" type="button" class="add-after" (click)="openList(after())">Add after</button>
            <button matButton="outlined" type="button" class="or" (click)="or()">{{ block.type === 'group' ? 'Add variant' : 'Or…' }}</button>
            <button matButton="outlined" type="button" class="delete" (click)="delete()">Delete</button>
          </div>
        </section>
      }

      <mat-form-field class="result-field" floatLabel="always">
        <mat-label>Result, can be edited</mat-label>
        <textarea matInput class="result" spellcheck="false" [rows]="rows()" [value]="text()" (keydown.enter)="$event.preventDefault()"
          (input)="type($any($event.target).value)"></textarea>
      </mat-form-field>
      @if (unread(); as reason) { <p class="warning unread" role="status">This is not read back as blocks: {{ reason }}.</p> }
      <app-match-lines [regex]="text()" [use]="data.use" [reads]="data.reads" [replacement]="data.replacement" [pickable]="!!blocks()"
        (add)="addPicked($event.block, $event.atStart)" />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" class="cancel" (click)="ref.close()">Cancel</button>
      <button matButton="filled" type="button" class="apply" (click)="apply()">Apply</button>
    </mat-dialog-actions>

    <ng-template #alternatives let-variants let-at="at">
      @for (chain of variants; track $index; let i = $index) {
        <div class="variant" [class.one-of]="variants.length > 1">
          @if (variants.length > 1) {
            <div class="variant-head">
              <span>{{ i ? 'or' : 'either' }}</span>
              <button matIconButton type="button" class="remove-variant" [attr.aria-label]="'Delete variant ' + (i + 1)"
                (click)="deleteVariant(at, i)"><app-icon name="close" /></button>
            </div>
          }
          <div class="chain">
            @for (block of chain; track $index; let j = $index) {
              @if (block.type === 'group') {
                <div class="group-block" [class.selected]="isSelected(at, i, j)">
                  <button type="button" class="chip head" [attr.data-at]="key(at, i, j)" [attr.aria-pressed]="isSelected(at, i, j)"
                    (click)="select(at, i, j)"><small>{{ label(block).kind }}</small></button>
                  <ng-container *ngTemplateOutlet="alternatives; context: { $implicit: block.variants, at: path(at, i, j) }" />
                </div>
              } @else {
                <button type="button" class="chip" [class.anchor]="!('count' in block)" [class.selected]="isSelected(at, i, j)"
                  [class.loose]="dots().includes(block)" [attr.data-at]="key(at, i, j)" [attr.aria-pressed]="isSelected(at, i, j)"
                  (click)="select(at, i, j)"><small>{{ label(block).kind }}</small><b>{{ label(block).value }}</b></button>
              }
            }
            <button matButton="outlined" type="button" class="add" [attr.data-add]="path(at, i).join('.')"
              (click)="openList(path(at, i, chain.length))">Add</button>
          </div>
        </div>
      }
    </ng-template>
  `,
  styles: `
    .note { margin: 0 0 8px; color: var(--mat-sys-on-surface-variant); }
    .warning { margin: 4px 0; color: light-dark(#8a5300, #ffc46b); }
    mat-form-field { display: block; width: 100%; margin: 6px 0; }
    mat-slide-toggle { display: block; margin: 8px 0; }
    h3 { margin: 0 0 4px; font-size: 14px; }
    .chains { margin: 8px 0; }
    .variant.one-of { margin: 4px 0; padding-left: 8px; border-left: 2px solid var(--mat-sys-outline-variant); }
    .variant-head { display: flex; align-items: center; gap: 4px; color: var(--mat-sys-on-surface-variant); }
    .variant-head { --icon-size: 16px; }
    .chain { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .chip { display: flex; flex-direction: column; min-width: 40px; max-width: 100%; min-height: 40px; justify-content: center;
      padding: 3px 10px; font: inherit; text-align: left; color: inherit; background: var(--mat-sys-surface-container-high);
      border: 2px solid transparent; border-radius: 8px; cursor: pointer; }
    .chip small { font-size: 11px; color: var(--mat-sys-on-surface-variant); }
    .chip b { font: 13px/1.4 ui-monospace, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
    .chip.anchor { background: transparent; border: 2px dashed var(--mat-sys-outline-variant); }
    .chip.loose { background: color-mix(in srgb, light-dark(#b26a00, #ffc46b) 22%, transparent); }
    .chip.selected, .group-block.selected { border: 2px solid var(--mat-sys-primary); }
    .group-block { min-width: 0; max-width: 100%; padding: 4px 6px 6px; border: 2px solid var(--mat-sys-outline-variant); border-radius: 10px; }
    .group-block > .head { min-height: 28px; margin-bottom: 4px; border: 0; }
    .panel { margin: 12px 0; padding: 10px 12px; border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; }
    .panel .head { display: flex; align-items: center; }
    .panel .head h3 { flex: 1; }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 6px; max-height: 240px; overflow: auto; padding: 2px; }
    .offer { display: flex; flex-direction: column; padding: 6px 10px; font: inherit; text-align: left; color: inherit;
      background: var(--mat-sys-surface-container-high); border: 0; border-radius: 8px; cursor: pointer; }
    .offer small { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .signs, .operations { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 0; }
    .result-field { margin-top: 12px; }
    .result { font-family: ui-monospace, Consolas, monospace; font-size: 13px; overflow-wrap: anywhere; }
  `,
})
export class RegexEditor {
  protected readonly data = inject<RegexEdit>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<RegexEditor, string>>(MatDialogRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly counts = COUNTS;
  protected readonly signs = SIGNS;
  protected readonly runs = Object.entries(RUNS);
  protected readonly notWord = /\W/g;
  protected readonly label = describe;
  protected readonly show = show;
  protected readonly hidden = hidden;
  protected readonly captured = captured;

  private readonly regex = signal<Regex>(parseRegex(this.data.text));
  protected readonly blocks = computed(() => {
    const regex = this.regex();
    return 'raw' in regex ? undefined : regex;
  });
  protected readonly reason = computed(() => {
    const regex = this.regex();
    return 'raw' in regex ? regex.reason : '';
  });
  protected readonly text = computed(() => writeRegex(this.regex()));
  /** Why blocks that were changed cannot be read again: they may not be a valid regex. */
  protected readonly unread = computed(() => {
    const read = this.blocks() && parseRegex(this.text());
    return read && 'raw' in read ? read.reason : undefined;
  });
  protected readonly rows = computed(() => Math.min(6, Math.ceil(this.text().length / 60) || 1));
  protected readonly dots = computed(() => looseDots(this.blocks()?.variants ?? []));

  private readonly selected = signal<Path | undefined>(undefined);
  /** Where a new block goes; undefined: the list of blocks is closed. */
  protected readonly adding = signal<Path | undefined>(undefined);
  protected readonly wanted = linkedSignal({ source: this.adding, computation: () => '' });
  protected readonly found = computed(() => search(this.wanted()));
  protected readonly block = computed(() => {
    const at = this.selected();
    return at && this.blocks() ? blockAt(this.blocks()!.variants, at) : undefined;
  });
  protected readonly index = computed(() => this.selected()?.at(-1) ?? 0);
  protected readonly last = computed(() => chainAt(this.blocks()!.variants, this.selected()!.slice(0, -1)).length - 1);
  protected readonly loose = computed(() => !!this.block() && this.dots().includes(this.block()!));
  protected readonly count = computed(() => {
    const block = this.block();
    return block && 'count' in block ? block.count : undefined;
  });
  protected readonly times = computed(() => {
    const count = this.count() ?? '';
    const lazy = count.length > 1 && count.endsWith('?');
    const greedy = lazy ? count.slice(0, -1) : count;
    const numbered = greedy.startsWith('{');
    return { lazy, choice: numbered ? '{' : greedy, bounds: numbered ? greedy.slice(1, -1) : '' };
  });
  /** A piece that can be captured: anything but the anchors, which match no text. */
  protected readonly capturable = computed(() => !['start', 'end', 'boundary'].includes(this.block()?.type ?? ''));
  /** null: not captured. */
  protected readonly name = computed(() => {
    const block = this.block();
    return block?.type === 'group' || block?.type === 'words' ? block.capture : null;
  });

  constructor() {
    // A click beside the window or Escape must not lose a change.
    effect(() => (this.ref.disableClose = this.text() !== this.data.text));
  }

  protected path(at: Path, ...more: number[]): Path {
    return [...at, ...more];
  }

  protected key(at: Path, variant: number, index: number) {
    return [...at, variant, index].join('.');
  }

  protected isSelected(at: Path, variant: number, index: number) {
    return this.selected()?.join('.') === this.key(at, variant, index);
  }

  protected select(at: Path, variant: number, index: number) {
    this.adding.set(undefined);
    this.selected.set([...at, variant, index]);
    this.reveal('.settings');
  }

  private focus(selector: string) {
    afterNextRender(() => this.element.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  private reveal(selector: string) {
    afterNextRender(() => this.element.querySelector(selector)?.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
  }

  private change(variants: Block[][]) {
    this.regex.set({ ...this.blocks()!, variants });
  }

  protected ignoreCase(ignoreCase: boolean) {
    this.regex.set({ ...this.blocks()!, ignoreCase });
  }

  protected type(text: string) {
    this.selected.set(undefined);
    this.adding.set(undefined);
    this.regex.set(parseRegex(text));
  }

  protected openList(at: Path) {
    this.adding.set(at);
    this.focus('.search');
    this.reveal('.offers');
  }

  protected closeList() {
    const at = this.adding()!;
    this.adding.set(undefined);
    this.focus(`[data-add="${at.slice(0, -1).join('.')}"]`);
  }

  protected add(offer: Offer) {
    const at = this.adding()!;
    this.change(insert(this.blocks()!.variants, at, offer.make()));
    this.adding.set(undefined);
    this.selected.set(at);
    this.focus(`[data-at="${at.join('.')}"]`);
  }

  protected addPicked(block: Block, atStart: boolean) {
    const added = addPicked(this.blocks()!.variants, this.selected(), block, atStart && this.data.use !== 'rule');
    this.change(added.variants);
    this.adding.set(undefined);
    // The next piece goes behind this one.
    this.selected.set(added.at);
  }

  private replace(block: Block) {
    this.change(replace(this.blocks()!.variants, this.selected()!, block));
  }

  protected edit(change: object) {
    this.replace(editBlock(this.block()!, change as Partial<Block>));
  }

  protected kind(set: RunSet) {
    const block = this.block() as Extract<Block, { type: 'run' }>;
    const brackets = set === 'chars' || set === 'except';
    this.edit({ set, chars: brackets ? block.chars ?? 'abc' : undefined });
  }

  protected words(words: string[]) {
    return words.map(show).join('\n');
  }

  protected setWords(text: string) {
    // An empty line is not a word; it stays in the input while the next word is typed.
    this.edit({ words: lines(text).map(hidden) });
  }

  protected setCount(choice: string) {
    const count = choice === '{' ? '{2}' : choice;
    this.edit({ count: count && this.times().lazy ? `${count}?` : count });
  }

  protected setBounds(bounds: string) {
    if (BOUNDS.test(bounds)) this.edit({ count: `{${bounds}}${this.times().lazy ? '?' : ''}` });
  }

  protected setLazy(lazy: boolean) {
    this.edit({ count: lazy ? `${this.count()}?` : this.count()!.slice(0, -1) });
  }

  /** In stage.regex only a named piece gives a value. */
  protected newName() {
    return this.data.use === 'extract' ? freeName(this.blocks()!.variants) : '';
  }

  protected capture(name: string | null) {
    const variants = this.blocks()!.variants;
    this.change(setCapture(variants, this.selected()!, name));
  }

  protected realDot() {
    this.replace({ type: 'text', text: '.', count: '', source: '\\.' });
  }

  protected after(): Path {
    return [...this.selected()!.slice(0, -1), this.index() + 1];
  }

  protected shift(by: -1 | 1) {
    if (this.index() + by < 0 || this.index() + by > this.last()) return;
    const at = this.selected()!;
    this.change(move(this.blocks()!.variants, at, by));
    this.selected.set([...at.slice(0, -1), this.index() + by]);
  }

  protected or() {
    this.change(addOr(this.blocks()!.variants, this.selected()!));
  }

  protected delete() {
    const at = this.selected()!;
    const chain = at.slice(0, -1);
    this.change(remove(this.blocks()!.variants, at));
    const left = chainAt(this.blocks()!.variants, chain).length;
    this.selected.set(left ? [...chain, Math.min(this.index(), left - 1)] : undefined);
    this.focus(left ? `[data-at="${this.selected()!.join('.')}"]` : `[data-add="${chain.join('.')}"]`);
  }

  protected deleteVariant(at: Path, variant: number) {
    this.selected.set(undefined);
    this.adding.set(undefined);
    this.change(removeVariant(this.blocks()!.variants, at, variant));
    this.focus('.add');
  }

  protected apply() {
    const text = this.text();
    this.ref.close(text === this.data.text ? undefined : text);
  }
}
