import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { ApiClient } from '../api/api';

@Component({
  selector: 'app-about-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>About</h2>
    <mat-dialog-content>
      <p class="name">ESP-RS Builder</p>
      <p class="line">Add-on version: <b>{{ version() }}</b></p>
      <p class="line muted">Visual builder for Rust + Embassy firmware (ESP32-C6, ESP32-S3).</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .name { margin: 0 0 8px; font-size: var(--ui-text-title); font-weight: 500; }
    .line { margin: 0 0 6px; }
    .muted { color: var(--ui-muted); font-size: var(--ui-text-min); }
  `,
})
export class AboutDialog {
  protected readonly version = signal('...');

  constructor() {
    inject(ApiClient)
      .info()
      .then((i) => this.version.set(i.version))
      .catch(() => this.version.set('unknown'));
  }
}
