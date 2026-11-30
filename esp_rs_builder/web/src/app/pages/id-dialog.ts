import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { idProblem } from './dashboard-logic';

export interface IdDialogData {
  title: string;
  confirm: string;
  /** Id being renamed (not a clash with itself); empty for clone. */
  own?: string;
  initial: string;
  existing: readonly string[];
}

/** Rename and clone: asks for the new file name (id) and checks it live against the stored devices. */
@Component({
  selector: 'app-id-dialog',
  imports: [MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <mat-form-field appearance="outline" class="full">
        <mat-label>Name (file name without .yaml)</mat-label>
        <input matInput class="mono" [value]="id()" (input)="id.set(asText($event))" (keydown.enter)="submit()" cdkFocusInitial />
        <mat-hint>{{ problem() ?? 'Free' }}</mat-hint>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button [disabled]="problem() !== null" (click)="submit()">{{ data.confirm }}</button>
    </mat-dialog-actions>
  `,
  styles: `.full { width: 100%; }`,
})
export class IdDialog {
  protected readonly data = inject<IdDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<IdDialog, string>>(MatDialogRef);
  protected readonly id = signal(this.data.initial);
  protected readonly problem = computed(() => idProblem(this.id(), this.data.existing, this.data.own));

  protected asText(e: Event): string {
    return (e.target as HTMLInputElement).value.trim();
  }

  protected submit(): void {
    if (this.problem() === null) this.ref.close(this.id());
  }
}
