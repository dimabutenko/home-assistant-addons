// The window that builds and edits a regex as a chain of blocks (ARCHITECTURE.md, "Block editor").
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { RegexUse } from './model/fields.ts';
import { MatchLines } from './match-lines.ts';
import { RegexBlocks } from './regex-blocks.ts';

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

/** Closes with the new text; nothing: the field is left as it is. */
@Component({
  selector: 'app-regex-editor',
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatchLines, RegexBlocks],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Regex of {{ data.name }}</h2>
    <mat-dialog-content>
      @if (data.use === 'rule') { <p class="note">It has to match the whole value.</p> }
      <app-regex-blocks [text]="text()" [use]="data.use" (changed)="text.set($event)" />
      <mat-form-field class="result-field" floatLabel="always">
        <mat-label>Result, can be edited</mat-label>
        <textarea matInput class="result" spellcheck="false" [rows]="rows()" [value]="text()" (keydown.enter)="$event.preventDefault()"
          (input)="type($any($event.target).value)"></textarea>
      </mat-form-field>
      <app-match-lines [regex]="text()" [use]="data.use" [reads]="data.reads" [replacement]="data.replacement" [pickable]="!!blocks()?.blocks()"
        (add)="blocks()?.addPicked($event.block, $event.atStart)" />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" class="cancel" (click)="ref.close()">Cancel</button>
      <button matButton="filled" type="button" class="apply" (click)="apply()">Apply</button>
    </mat-dialog-actions>
  `,
  styles: `
    .note { margin: 0 0 8px; color: var(--mat-sys-on-surface-variant); }
    mat-form-field { display: block; width: 100%; margin: 6px 0; }
    .result-field { margin-top: 12px; }
    .result { font-family: ui-monospace, Consolas, monospace; font-size: 13px; overflow-wrap: anywhere; }
  `,
})
export class RegexEditor {
  protected readonly data = inject<RegexEdit>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<RegexEditor, string>>(MatDialogRef);
  protected readonly blocks = viewChild(RegexBlocks);
  protected readonly text = signal(this.data.text);
  protected readonly rows = computed(() => Math.min(6, Math.ceil(this.text().length / 60) || 1));

  constructor() {
    // A click beside the window or Escape must not lose a change.
    effect(() => (this.ref.disableClose = this.text() !== this.data.text));
  }

  protected type(text: string) {
    this.blocks()?.reset();
    this.text.set(text);
  }

  protected apply() {
    const text = this.text();
    this.ref.close(text === this.data.text ? undefined : text);
  }
}
