import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Diag, catalog } from './model';
import type { Comp } from './model';
import { Tile } from '../shared/tile';

export const STUB_HINT = 'Not implemented yet: the option names are imported, the firmware module is missing.';

export interface AddComponentData {
  components: Comp[];
  /** Singletons already in the YAML cannot be added twice. */
  isAdded: (c: Comp) => boolean;
}

/** "Add component": searchable catalog with kind filter; stubs are greyed out. Closes with the component id. */
@Component({
  selector: 'app-add-component-dialog',
  imports: [MatDialogModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, Tile],
  template: `
    <h2 mat-dialog-title>Add component</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="full">
        <mat-icon matPrefix>search</mat-icon>
        <input matInput placeholder="Search components..." aria-label="Search components" [value]="query()" (input)="query.set(text($event))" cdkFocusInitial />
      </mat-form-field>
      <div class="kinds" role="group" aria-label="Kind">
        <button mat-button [class.on]="kind() === ''" (click)="kind.set('')">All ({{ all().length }})</button>
        @for (k of kinds(); track k[0]) {
          <button mat-button [class.on]="kind() === k[0]" (click)="kind.set(k[0])">{{ k[0] }} ({{ k[1] }})</button>
        }
      </div>
      <div class="count">{{ shown().length }} of {{ all().length }}</div>
      <div class="list ui-scroller">
        @for (e of shown(); track e.id) {
          <app-tile
            [title]="e.title"
            [description]="e.stub ? 'not implemented' : e.kind"
            [class.stub]="e.stub"
            [attr.title]="e.stub ? stubHint : null"
            [attr.aria-disabled]="e.stub || e.added"
            (click)="pick(e)"
          >
            @if (e.added) {
              <span class="added">Added</span>
            }
          </app-tile>
        } @empty {
          <div class="empty">No component matches.</div>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Close</button></mat-dialog-actions>
  `,
  styles: `
    .full { width: 100%; }
    .kinds { display: flex; flex-wrap: wrap; gap: 4px; margin: 10px 0 4px; }
    .kinds .on { background: var(--mat-sys-primary-container); }
    .count { font-size: var(--ui-text-caption); color: var(--ui-muted); margin: 4px 0; }
    .list { display: grid; gap: 8px; max-height: 46vh; overflow: auto; padding-right: 4px; }
    .stub { opacity: 0.5; cursor: not-allowed; }
    .added { margin-left: auto; font-size: var(--ui-text-caption); color: var(--ui-muted); }
    .empty { padding: 16px; color: var(--ui-muted); text-align: center; }
  `,
})
export class AddComponentDialog {
  protected readonly data = inject<AddComponentData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<AddComponentDialog, string>>(MatDialogRef);
  protected readonly stubHint = STUB_HINT;
  protected readonly query = signal('');
  protected readonly kind = signal('');
  protected readonly all = computed(() => catalog(this.data.components, '', this.data.isAdded));
  protected readonly kinds = computed(() => {
    const n = new Map<string, number>();
    for (const e of this.all()) n.set(e.kind, (n.get(e.kind) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  });
  protected readonly shown = computed(() =>
    catalog(this.data.components, this.query(), this.data.isAdded).filter((e) => !this.kind() || e.kind === this.kind()),
  );

  protected text(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected pick(e: { id: string; stub: boolean; added: boolean }): void {
    if (!e.stub && !e.added) this.ref.close(e.id);
  }
}

/** Result of `validate`: counts and every message. */
@Component({
  selector: 'app-diagnostics-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.length ? 'Validation found ' + data.length + (data.length === 1 ? ' problem' : ' problems') : 'Valid' }}</h2>
    <mat-dialog-content>
      @if (!data.length) {
        <p>The configuration has no errors or warnings.</p>
      }
      <ul>
        @for (d of data; track $index) {
          <li [class.warn]="d.severity !== 'error'">
            <b>{{ d.severity }}</b> <code>{{ d.path || '(device)' }}</code> {{ d.message }}
          </li>
        }
      </ul>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Close</button></mat-dialog-actions>
  `,
  styles: `
    ul { margin: 0; padding-left: 18px; display: grid; gap: 6px; }
    li { color: var(--mat-sys-error); }
    li.warn { color: #b26a00; }
    code { color: var(--mat-sys-on-surface); }
  `,
})
export class DiagnosticsDialog {
  protected readonly data = inject<Diag[]>(MAT_DIALOG_DATA);
}

export type UnsavedChoice = 'save' | 'discard';

/** Leaving with unsaved changes. Closes with `save`, `discard` or nothing (stay). */
@Component({
  selector: 'app-unsaved-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Unsaved changes</h2>
    <mat-dialog-content>This device has changes that are not saved.</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Stay</button>
      <button mat-button mat-dialog-close="discard">Discard</button>
      <button mat-flat-button mat-dialog-close="save" cdkFocusInitial>Save</button>
    </mat-dialog-actions>
  `,
})
export class UnsavedDialog {}
