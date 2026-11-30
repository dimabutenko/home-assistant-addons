import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { Tile } from '../shared/tile';
import { serialSupported } from './build-logic';

export type InstallChoice = 'download' | 'flash';

/** "How do you want to install the firmware?" - the choice is acted on by the jobs dialog after the build. */
@Component({
  selector: 'app-install-dialog',
  imports: [MatDialogModule, MatButtonModule, Tile],
  template: `
    <h2 mat-dialog-title>How do you want to install the firmware?</h2>
    <mat-dialog-content>
      <div class="list">
        <app-tile
          icon="usb"
          title="Plug into this computer"
          [description]="serial ? 'Flash a board connected to this computer over USB (Web Serial)' : 'Needs a Chromium-based browser (Chrome, Edge) over HTTPS or localhost'"
          [class.off]="!serial"
          [attr.aria-disabled]="!serial"
          (click)="serial && pick('flash')"
        />
        <app-tile
          icon="download"
          title="Download firmware"
          description="Build the firmware and save the .bin image to flash it yourself"
          (click)="pick('download')"
        />
      </div>
      <p class="hint">The firmware is built from the current YAML. It takes a few minutes the first time.</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Cancel</button></mat-dialog-actions>
  `,
  styles: `
    .list { display: grid; gap: 8px; }
    .off { opacity: 0.5; cursor: not-allowed; }
    .hint { margin: 12px 0 0; color: var(--ui-muted); font-size: var(--ui-text-min); }
  `,
})
export class InstallDialog {
  protected readonly serial = serialSupported();
  private readonly ref = inject(MatDialogRef<InstallDialog, InstallChoice>);

  protected pick(choice: InstallChoice): void {
    this.ref.close(choice);
  }
}
