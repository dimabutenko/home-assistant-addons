import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Confirm } from '../shared/confirm-dialog';
import { GroupHeader } from '../shared/group-header';
import { Notify } from '../shared/notify.service';
import { StatusPill } from '../shared/status-pill';
import { Tile } from '../shared/tile';

/** `#/kit`: every shared piece on one page, used to check the design rules by eye and in tests. */
@Component({
  selector: 'app-kit',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, GroupHeader, StatusPill, Tile],
  template: `
    <div class="page">
      <app-group-header title="Controls" />
      <div class="row" id="controls">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
          <mat-icon matPrefix>search</mat-icon>
          <input matInput placeholder="Search..." />
        </mat-form-field>
        <button mat-stroked-button><mat-icon>filter_list</mat-icon> Filters</button>
        <button mat-flat-button>Save</button>
        <button mat-button>Select multiple</button>
        <button mat-icon-button aria-label="More"><mat-icon>more_vert</mat-icon></button>
        <button mat-icon-button aria-label="Install"><mat-icon>download</mat-icon></button>
        <span class="count"><b>{{ clicks() }}</b> clicks</span>
        <button mat-button (click)="clicks.set(clicks() + 1)">Count</button>
      </div>

      <app-group-header title="Sensor" [count]="2" />
      <div class="grid">
        <app-tile title="Pulse counter" description="Counts pulses on a GPIO" icon="speed" />
        <app-tile title="Plain sensor" icon="sensors" />
      </div>

      <app-group-header title="Status" />
      <div class="row">
        <app-status-pill state="ok" />
        <app-status-pill state="failed" />
        <app-status-pill state="never" />
        <app-status-pill state="building" />
      </div>

      <app-group-header title="Dialogs and messages" />
      <div class="row">
        <button mat-stroked-button (click)="confirm()">Confirm dialog</button>
        <button mat-stroked-button (click)="notify.info('Saved')">Snackbar</button>
        <button mat-stroked-button (click)="notify.error('Something failed')">Error snackbar</button>
      </div>
    </div>
  `,
  styles: `
    .page { max-width: 880px; margin: 0 auto; padding: 8px 16px 32px; }
    .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .search { width: 240px; }
    .count { font-size: var(--ui-text-min); color: var(--ui-muted); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px; align-items: start; }
  `,
})
export class Kit {
  protected readonly notify = inject(Notify);
  private readonly confirmDialog = inject(Confirm);
  protected readonly clicks = signal(0);

  protected confirm(): void {
    void this.confirmDialog.ask({
      title: 'Delete device?',
      message: 'This removes the saved configuration.',
      confirm: 'Delete',
      danger: true,
    });
  }
}
