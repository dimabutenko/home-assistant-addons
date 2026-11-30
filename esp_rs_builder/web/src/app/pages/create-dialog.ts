import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { BoardSchema } from '../api/types';
import { idProblem } from './dashboard-logic';

export interface CreateDialogData {
  boards: BoardSchema[];
  existing: readonly string[];
}

export interface CreateResult {
  id: string;
  board: string;
}

/** Minimal "Create device" until the wizard of task 24 replaces it. */
@Component({
  selector: 'app-create-dialog',
  imports: [MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>Create device</h2>
    <mat-dialog-content class="body">
      <mat-form-field appearance="outline">
        <mat-label>Name</mat-label>
        <input matInput class="mono" [value]="id()" (input)="id.set(slug($event))" cdkFocusInitial />
        <mat-hint>{{ problem() ?? 'Becomes the file name ' + id() + '.yaml' }}</mat-hint>
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>Board</mat-label>
        <mat-select [value]="board()" (selectionChange)="board.set($event.value)">
          @for (b of data.boards; track b.id) {
            <mat-option [value]="b.id">{{ b.label }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button [disabled]="problem() !== null || !board()" (click)="submit()">Create</button>
    </mat-dialog-actions>
  `,
  styles: `.body { display: flex; flex-direction: column; gap: 16px; }`,
})
export class CreateDialog {
  protected readonly data = inject<CreateDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<CreateDialog, CreateResult>>(MatDialogRef);
  protected readonly id = signal('');
  protected readonly board = signal(this.data.boards[0]?.id ?? '');
  protected readonly problem = computed(() => idProblem(this.id(), this.data.existing));

  protected slug(e: Event): string {
    // Lenient while typing (a trailing '-' is allowed); the rule is checked by `idProblem`.
    return (e.target as HTMLInputElement).value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 63);
  }

  protected submit(): void {
    if (this.problem() === null && this.board()) this.ref.close({ id: this.id(), board: this.board() });
  }
}
