// The garlands of a try-on: any of them, or all.
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Help } from './help';
import { t } from './i18n';
import { Store } from './store';

interface Data { chosen: readonly string[]; on: boolean }

@Component({
  selector: 'app-tryon-dialog',
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, Help],
  template: `
    <h2 mat-dialog-title>{{ t('Try-on') }} <app-help keys="tryon" title="Try-on" /></h2>
    <mat-dialog-content>
      @if (store.devices().length > 1) {
        <mat-checkbox [checked]="all()" [indeterminate]="!all() && picked().length > 0" [disabled]="!free().length"
                      (change)="chosen.set($event.checked ? free() : [])">{{ t('All') }}</mat-checkbox>
      }
      @for (d of store.devices(); track d) {
        <mat-checkbox [checked]="picked().includes(d)" [disabled]="!free().includes(d)" (change)="pick(d, $event.checked)">
          {{ d }}@if (!free().includes(d)) { <span class="muted"> · {{ t('A position scan is running.') }}</span> }
        </mat-checkbox>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close>{{ t('Cancel') }}</button>
      <button matButton="filled" type="button" [disabled]="!picked().length" (click)="ref.close(picked())">
        {{ data.on ? t('Apply') : t('Turn on') }}</button>
    </mat-dialog-actions>`,
  styles: `mat-checkbox { display: block; }`,
})
export class TryOnDialog {
  protected store = inject(Store);
  protected readonly data = inject<Data>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<TryOnDialog>);
  protected readonly t = t;
  protected readonly chosen = signal<string[]>([...this.data.chosen]);
  /** A garland being scanned cannot be taken. */
  protected readonly free = computed(() => {
    const scanned = new Set(this.store.status().filter(s => s.scanning).map(s => s.name));
    return this.store.devices().filter(d => !scanned.has(d));
  });
  protected readonly picked = computed(() => this.free().filter(d => this.chosen().includes(d)));
  protected readonly all = computed(() => this.free().length > 0 && this.picked().length === this.free().length);

  constructor() { void this.store.loadStatus(false); }

  protected pick(name: string, on: boolean) {
    this.chosen.update(c => on ? [...c, name] : c.filter(d => d !== name));
  }
}

export const chooseGarlands = async (dialog: MatDialog, data: Data): Promise<string[] | undefined> =>
  await firstValueFrom(dialog.open(TryOnDialog, { data, width: '360px', maxWidth: '95vw' }).afterClosed()) || undefined;
