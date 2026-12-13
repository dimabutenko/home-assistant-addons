import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { t } from './i18n';

@Component({
  selector: 'app-confirm',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <mat-dialog-content>{{ data.text }}</mat-dialog-content>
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
