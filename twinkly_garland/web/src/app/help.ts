import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { helpText, t } from './i18n';

interface Data { title: string; text: string; image?: string }

@Component({
  selector: 'app-help-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      @for (line of lines; track $index) { <p>{{ line }}</p> }
      @if (data.image) { <img [src]="data.image" [alt]="data.title"> }
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button matButton mat-dialog-close>{{ t('Close') }}</button></mat-dialog-actions>`,
  styles: `img { display: block; width: 100%; min-width: 560px; }`,
})
export class HelpDialog {
  readonly data = inject<Data>(MAT_DIALOG_DATA);
  readonly lines = this.data.text.split('\n');
  protected readonly t = t;
}

/** "?" next to a setting: what it means and how it behaves. */
@Component({
  selector: 'app-help',
  imports: [MatButtonModule, MatIconModule],
  template: `<button matIconButton type="button" [attr.aria-label]="label()" (click)="show($event)"><mat-icon>help_outline</mat-icon></button>`,
  styles: `:host { display: inline-flex; flex: none; }`,
})
export class Help {
  private dialog = inject(MatDialog);
  readonly keys = input.required<string | string[]>();
  readonly title = input.required<string>();
  readonly image = input<string>();
  readonly label = computed(() => t('Help: {title}', { title: t(this.title()) }));

  show(e: Event) {
    e.preventDefault();
    e.stopPropagation();
    const data: Data = { title: t(this.title()), text: helpText(this.keys()) ?? t('No help yet.'), image: this.image() };
    this.dialog.open(HelpDialog, { data, maxWidth: this.image() ? '95vw' : '560px', width: this.image() ? '1100px' : undefined });
  }
}
