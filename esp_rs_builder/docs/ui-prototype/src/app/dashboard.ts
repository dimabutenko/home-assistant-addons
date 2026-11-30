import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonToggleModule } from '@angular/material/button-toggle';

interface Device {
  name: string;
  file: string;
  board: string;
  state: 'ok' | 'failed' | 'never' | 'building';
  label: string;
  hasBin: boolean;
}

@Component({
  selector: 'app-dashboard',
  imports: [MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatButtonToggleModule],
  template: `
    <div class="wrap">
      <div class="toolbar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
          <mat-icon matPrefix>search</mat-icon>
          <input matInput placeholder="Search devices..." />
        </mat-form-field>
        <mat-button-toggle-group hideSingleSelectionIndicator [value]="'cards'" aria-label="View">
          <mat-button-toggle value="cards"><mat-icon>grid_view</mat-icon></mat-button-toggle>
          <mat-button-toggle value="table"><mat-icon>table_rows</mat-icon></mat-button-toggle>
        </mat-button-toggle-group>
        <button mat-stroked-button class="dashed"><mat-icon>filter_list</mat-icon> Filters</button>
      </div>
      <div class="count"><b>{{ devices.length }}</b> devices <button mat-button class="sel"><mat-icon>checklist</mat-icon> Select multiple</button></div>
      <div class="grid">
        @for (d of devices; track d.file) {
          <div class="card">
            <div class="top">
              <div>
                <div class="name">{{ d.name }}</div>
                <div class="file mono">{{ d.file }}</div>
              </div>
              <span class="pill" [class]="d.state">
                <mat-icon>{{ d.state === 'ok' ? 'check_circle' : d.state === 'failed' ? 'error' : d.state === 'building' ? 'sync' : 'radio_button_unchecked' }}</mat-icon>
                {{ d.label }}
              </span>
            </div>
            <div class="board">{{ d.board }}</div>
            <div class="actions">
              <button mat-flat-button class="edit"><mat-icon>edit</mat-icon> Edit</button>
              @if (d.hasBin) {
                <button mat-stroked-button class="sq" aria-label="Install"><mat-icon>upload</mat-icon></button>
              }
              <button mat-stroked-button class="sq" aria-label="Logs"><mat-icon>article</mat-icon></button>
              <span class="spacer"></span>
              <button mat-stroked-button class="sq" aria-label="More"><mat-icon>more_vert</mat-icon></button>
            </div>
          </div>
        }
      </div>
      <button mat-fab extended class="fab"><mat-icon>add</mat-icon> Create device</button>
    </div>
  `,
  styles: `
    .wrap { padding: 16px 20px; position: relative; flex: 1; }
    .toolbar { display: flex; gap: 12px; align-items: center; }
    .search { width: 380px; }
    .dashed { border-style: dashed; }
    .count { margin: 10px 0 12px; font-size: 12px; color: var(--muted); display: flex; align-items: center; gap: 12px; }
    .sel { font-size: 12px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
    .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .name { font-size: 16px; font-weight: 500; }
    .file { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .board { font-size: 12px; color: var(--muted); border-top: 1px solid var(--line); padding-top: 10px; }
    .pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px 2px 6px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
    .pill mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .pill.ok { background: rgba(46, 160, 92, .16); color: #5fd38d; }
    .pill.failed { background: rgba(220, 70, 70, .16); color: #ff7b7b; }
    .pill.never { background: rgba(150, 160, 170, .14); color: #aab4be; }
    .pill.building { background: rgba(15, 155, 201, .18); color: #62c8e9; }
    .actions { display: flex; align-items: center; gap: 8px; }
    .edit { --mat-button-filled-container-color: var(--brand); --mat-button-filled-label-text-color: #fff; }
    .sq { min-width: 36px; padding: 0 8px; }
    .spacer { flex: 1; }
    .fab { position: fixed; right: 24px; bottom: 28px; --mat-fab-extended-container-color: var(--brand); --mat-fab-extended-label-text-color: #fff; }
  `,
})
export class Dashboard {
  protected readonly devices: Device[] = [
    { name: 'Bedroom Speaker', file: 'bedroom-speaker.yaml', board: 'ESP32-S3 DevKitC-1', state: 'ok', label: 'Built', hasBin: true },
    { name: 'Pump Controller', file: 'pump-controller.yaml', board: 'XIAO ESP32-C6', state: 'failed', label: 'Build failed', hasBin: false },
    { name: 'ESP32 Meters', file: 'esp32-meters.yaml', board: 'ESP32-C6 DevKitC-1', state: 'ok', label: 'Built', hasBin: true },
    { name: 'Garden Valve', file: 'garden-valve.yaml', board: 'XIAO ESP32-C6', state: 'building', label: 'Building', hasBin: false },
    { name: 'Demo Device', file: 'demo-device.yaml', board: 'ESP32-C6 DevKitC-1', state: 'never', label: 'Never built', hasBin: false },
  ];
}
