import { Component } from '@angular/core';
import { MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatChipsModule } from '@angular/material/chips';

interface Comp { icon: string; title: string; tag: string; text: string }

@Component({
  selector: 'app-add-config-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatChipsModule],
  template: `
    <div class="dh"><h2>Add configuration to ESP32-C6 DevKitC-1</h2><button mat-icon-button mat-dialog-close aria-label="Close"><mat-icon>close</mat-icon></button></div>
    <mat-dialog-content>
      <mat-form-field appearance="outline" subscriptSizing="dynamic" class="s">
        <mat-icon matPrefix>search</mat-icon>
        <input matInput placeholder="Search components..." />
      </mat-form-field>
      <div class="cnt">21 of 31 components</div>
      <div class="grid">
        @for (c of comps; track c.title) {
          <div class="cc">
            <div class="ct">
              <div class="ic"><mat-icon>{{ c.icon }}</mat-icon></div>
              <div><div class="nm">{{ c.title }}</div><span class="tag">{{ c.tag }}</span></div>
            </div>
            <p>{{ c.text }}</p>
            <div class="cf"><a href="#">More info <mat-icon>open_in_new</mat-icon></a><button mat-button class="add"><mat-icon>add</mat-icon> Add</button></div>
          </div>
        }
      </div>
    </mat-dialog-content>
  `,
  styles: `
    .dh { display: flex; align-items: center; justify-content: space-between; background: var(--brand); color: #fff; padding: 4px 8px 4px 20px; }
    .dh h2 { font-size: 15px; font-weight: 500; margin: 0; }
    .dh button { color: #fff; }
    mat-dialog-content { padding-top: 16px !important; max-height: 62vh; }
    .s { width: 100%; }
    .cnt { font-size: 12px; color: var(--muted); margin: 8px 0 12px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .cc { background: var(--panel-2); border: 1px solid var(--line); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
    .ct { display: flex; gap: 12px; align-items: center; }
    .ic { width: 44px; height: 44px; border-radius: 8px; background: #05080a; display: grid; place-items: center; flex: none; }
    .ic mat-icon { color: #fff; }
    .nm { font-weight: 500; }
    .tag { font-size: 10px; letter-spacing: .05em; background: #2a3139; border-radius: 4px; padding: 1px 6px; color: #c8d0d8; }
    p { margin: 0; font-size: 12.5px; color: var(--muted); line-height: 1.45; }
    .cf { display: flex; justify-content: space-between; align-items: center; margin-top: auto; }
    .cf a { color: var(--brand); font-size: 12px; text-decoration: none; display: inline-flex; align-items: center; gap: 2px; }
    .cf a mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .add { color: var(--brand); }
  `,
})
export class AddConfigDialog {
  protected readonly comps: Comp[] = [
    { icon: 'lan', title: 'Async TCP', tag: 'CORE', text: '' },
    { icon: 'wifi_tethering_error', title: 'Captive Portal', tag: 'CORE', text: 'A fallback mechanism for when connecting to the configured WiFi fails.' },
    { icon: 'settings_input_component', title: 'Dashboard Import', tag: 'CORE', text: '' },
    { icon: 'bug_report', title: 'Debug Component', tag: 'CORE', text: 'Used to debug problems with the device. At startup it prints useful information like the reset reason.' },
    { icon: 'cloud_download', title: 'OTA Updates', tag: 'OTA', text: 'The Over-The-Air platform allows you to remotely install modified firmware binaries onto your devices.' },
    { icon: 'settings_ethernet', title: 'Ethernet Component', tag: 'CORE', text: 'Enables wired Ethernet connections for supported boards.' },
  ];
}
