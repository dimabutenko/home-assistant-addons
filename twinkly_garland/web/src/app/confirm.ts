import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { Help } from './help';
import { t } from './i18n';

@Component({
  selector: 'app-confirm',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <mat-dialog-content style="white-space: pre-line">{{ data.text }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close>{{ t('Cancel') }}</button>
      <button matButton="filled" [mat-dialog-close]="true">{{ data.ok }}</button>
    </mat-dialog-actions>`,
})
export class Confirm {
  readonly data = inject<{ text: string; ok: string }>(MAT_DIALOG_DATA);
  protected readonly t = t;
}

export const confirm = async (dialog: MatDialog, text: string, ok: string) =>
  !!await firstValueFrom(dialog.open(Confirm, { data: { text, ok }, maxWidth: '420px' }).afterClosed());

@Component({
  selector: 'app-rename',
  imports: [MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, Help],
  template: `
    <h2 mat-dialog-title>{{ t('Rename') }} <app-help keys="name" title="Name" /></h2>
    <mat-dialog-content>
      <mat-form-field class="full">
        <mat-label>{{ t('Name') }}</mat-label>
        <input matInput maxlength="32" cdkFocusInitial #name [value]="data" (keydown.enter)="ref.close(name.value.trim())">
        <mat-hint>{{ t('Applied by Save.') }}</mat-hint>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close>{{ t('Cancel') }}</button>
      <button matButton="filled" type="button" (click)="ref.close(name.value.trim())">{{ t('Rename') }}</button>
    </mat-dialog-actions>`,
})
export class Rename {
  readonly data = inject<string>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<Rename>);
  protected readonly t = t;
}

export const rename = async (dialog: MatDialog, name: string): Promise<string | undefined> =>
  await firstValueFrom(dialog.open(Rename, { data: name, width: '360px', maxWidth: '95vw' }).afterClosed()) || undefined;
