import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ApiClient, ApiError } from '../api/api';
import { Notify } from '../shared/notify.service';
import { latestFirmware } from './build-logic';
import { InstallChoice, InstallDialog } from './install-dialog';
import { JobsDialog, JobsDialogData } from './jobs-dialog';

/** The build / install entry points shared by the device page and the dashboard. */
@Injectable({ providedIn: 'root' })
export class BuildActions {
  private readonly dialog = inject(MatDialog);
  private readonly api = inject(ApiClient);
  private readonly notify = inject(Notify);

  /** Ask how to install, then build `yaml` and download / flash the image. */
  async install(device: string, yaml: string, unsaved = false): Promise<void> {
    const choice = await firstValueFrom(
      this.dialog.open<InstallDialog, unknown, InstallChoice>(InstallDialog, { width: '520px' }).afterClosed(),
    );
    if (choice) this.open({ device, yaml, then: choice, unsaved });
  }

  /** Build only; the log and the result stay in the dialog. */
  build(device: string, yaml: string, unsaved = false): void {
    this.open({ device, yaml, unsaved });
  }

  history(device: string): void {
    this.open({ device });
  }

  /** Live device log over Web Serial. */
  async logs(device: string): Promise<void> {
    // lazy chunk: keeps the select and the serial monitor out of the initial bundle
    const { LogsDialog } = await import('./logs-dialog');
    this.dialog.open(LogsDialog, { width: '980px', maxWidth: '96vw', data: { device } });
  }

  /** Download the newest stored image of the device without building. */
  async downloadLatest(device: string): Promise<void> {
    try {
      const latest = latestFirmware(await this.api.deviceBuilds(device));
      if (!latest) {
        this.notify.error(`${device} has no stored firmware image yet. Build it first.`);
        return;
      }
      const a = document.createElement('a');
      a.href = this.api.firmwareUrl(latest.id);
      a.download = `${device}.bin`;
      a.click();
    } catch (e) {
      this.notify.error(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }

  private open(data: JobsDialogData): void {
    this.dialog.open(JobsDialog, { width: '860px', maxWidth: '96vw', data });
  }
}
