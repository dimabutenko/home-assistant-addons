import { AfterViewInit, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { AddConfigDialog } from './add-config-dialog';

type Layout = 'form' | 'split' | 'yaml';
interface Tile { icon: string; title: string; sub?: string; key: string }
interface Seg { t: string; c: string }

const YAML = `esphome:
  name: demo-device
  friendly_name: Demo Device

esp32:
  board: esp32-c6-devkitc-1
  framework:
    type: esp-idf

logger:

api:

ota:
  - platform: esphome

wifi:
  ssid: !secret wifi_ssid
  password: !secret wifi_password
  power_save_mode: none

sensor:
  - platform: wifi_signal
    name: "WiFi Signal dB"
    id: wifi_signal_db
    update_interval: 60s

switch:
  - platform: gpio
    pin: GPIO20
    id: relay
    name: Relay

button:
  - platform: template
    name: "Pulse relay"
    id: btn_pulse
    on_press:
      - switch.turn_on: relay
      - delay: 500ms
      - switch.turn_off: relay`;

function seg(line: string): Seg[] {
  const m = /^(\s*(?:- )?)([A-Za-z0-9_.]+)(:)(.*)$/.exec(line);
  if (!m) return [{ t: line, c: '' }];
  const out: Seg[] = [{ t: m[1], c: '' }, { t: m[2], c: 'k' }, { t: m[3], c: '' }];
  const v = m[4];
  if (v.includes('!secret')) out.push({ t: v, c: 's' });
  else if (v.trim().startsWith('"')) out.push({ t: v, c: 'q' });
  else out.push({ t: v, c: 'v' });
  return out;
}

@Component({
  selector: 'app-editor',
  imports: [
    MatButtonModule, MatIconModule, MatExpansionModule, MatButtonToggleModule, MatFormFieldModule,
    MatInputModule, MatSelectModule, MatSlideToggleModule, MatChipsModule, MatDialogModule, MatDividerModule,
  ],
  template: `
    <div class="shell">
      <aside class="nav">
        <div class="navhead">Device navigator <span class="sp"></span><mat-icon>search</mat-icon></div>
        <div class="hint">Navigate, add and remove options to define your device and its functionality.</div>
        <mat-accordion displayMode="flat" [multi]="false">
          <mat-expansion-panel [expanded]="open() === 'core'" (opened)="open.set('core')" hideToggle="false">
            <mat-expansion-panel-header>
              <mat-panel-title><mat-icon>settings</mat-icon> Core configuration</mat-panel-title>
            </mat-expansion-panel-header>
            <div class="hint2">Your base functionality to allow your board to run/function.</div>
            @for (t of core; track t.key) {
              <button class="tile" [class.active]="section() === t.key" (click)="section.set(t.key)">
                <mat-icon>{{ t.icon }}</mat-icon>
                <span class="tt"><b>{{ t.title }}</b>@if (t.sub) {<small>{{ t.sub }}</small>}</span>
                <mat-icon class="chev">chevron_right</mat-icon>
              </button>
            }
            <button mat-flat-button class="addcfg" (click)="addDialog()"><mat-icon>settings</mat-icon> Add configuration <span class="sp"></span><mat-icon iconPositionEnd>add_circle_outline</mat-icon></button>
          </mat-expansion-panel>
          <mat-expansion-panel [expanded]="open() === 'components'" (opened)="open.set('components')">
            <mat-expansion-panel-header>
              <mat-panel-title><mat-icon>memory</mat-icon> Components</mat-panel-title>
            </mat-expansion-panel-header>
            <div class="hint2">You can add components after finishing your core configuration e.g. sensors.</div>
            <div class="grp"><mat-icon>sensors</mat-icon> SENSOR <span class="cnt">1</span></div>
            <button class="tile"><span class="tt"><b>sensor.wifi_signal</b><small>WiFi Signal dB</small></span><mat-icon class="chev">chevron_right</mat-icon></button>
            <div class="grp"><mat-icon>toggle_on</mat-icon> SWITCH <span class="cnt">1</span></div>
            <button class="tile"><span class="tt"><b>switch.gpio</b><small>Relay</small></span><mat-icon class="chev">chevron_right</mat-icon></button>
            <div class="grp"><mat-icon>smart_button</mat-icon> BUTTON <span class="cnt">1</span></div>
            <button class="tile"><span class="tt"><b>button.template</b><small>Pulse relay</small></span><mat-icon class="chev">chevron_right</mat-icon></button>
            <button mat-flat-button class="addcfg" (click)="addDialog()"><mat-icon>add</mat-icon> Add component <span class="sp"></span><mat-icon iconPositionEnd>add_circle_outline</mat-icon></button>
          </mat-expansion-panel>
          <mat-expansion-panel [expanded]="open() === 'automations'" (opened)="open.set('automations')">
            <mat-expansion-panel-header>
              <mat-panel-title><mat-icon>account_tree</mat-icon> Automations</mat-panel-title>
            </mat-expansion-panel-header>
            <div class="hint2">React to events on the device.</div>
            <button class="tile"><span class="tt"><b>button.on_press</b><small>Pulse relay</small></span><mat-icon class="chev">chevron_right</mat-icon></button>
          </mat-expansion-panel>
        </mat-accordion>
      </aside>

      <section class="work">
        <div class="wbar">
          <span class="ttl">Editing <b>Demo Device</b> <small class="mono">demo-device.yaml</small></span>
          <span class="sp"></span>
          <mat-button-toggle-group hideSingleSelectionIndicator [value]="layout()" (change)="layout.set($event.value)" aria-label="Layout">
            <mat-button-toggle value="form" title="Show components only"><mat-icon>view_sidebar</mat-icon></mat-button-toggle>
            <mat-button-toggle value="split" title="Split view"><mat-icon>vertical_split</mat-icon></mat-button-toggle>
            <mat-button-toggle value="yaml" title="Show YAML editor only"><mat-icon>code</mat-icon></mat-button-toggle>
          </mat-button-toggle-group>
        </div>
        <div class="panes">
          @if (layout() !== 'yaml') {
            <div class="form">
              <div class="head">
                <div>
                  <h2>WiFi Component <a href="#">Docs <mat-icon>open_in_new</mat-icon></a></h2>
                  <p>This core component sets up WiFi connections to access points for you. You need to have a network configuration (such as WiFi or Ethernet) or the build will fail in the config validation stage.</p>
                </div>
                <div class="pic"><mat-icon>wifi</mat-icon></div>
              </div>
              <mat-divider></mat-divider>
              <div class="field">
                <div class="lab">SSID <mat-icon class="ext">open_in_new</mat-icon></div>
                <div class="desc">The SSID or WiFi network name.</div>
                <div class="row">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
                    <mat-select value="wifi_ssid"><mat-option value="wifi_ssid">wifi_ssid (secret)</mat-option><mat-option value="">Enter value…</mat-option></mat-select>
                    <mat-icon matPrefix>key</mat-icon>
                  </mat-form-field>
                </div>
              </div>
              <div class="field">
                <div class="lab">Password <mat-icon class="ext">open_in_new</mat-icon></div>
                <div class="desc">The password to present to the authentication server.</div>
                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
                  <mat-select value="wifi_password"><mat-option value="wifi_password">wifi_password (secret)</mat-option></mat-select>
                  <mat-icon matPrefix>key</mat-icon>
                </mat-form-field>
              </div>
              <mat-expansion-panel class="sub" [expanded]="false">
                <mat-expansion-panel-header><mat-panel-title>Fallback Access Point</mat-panel-title></mat-expansion-panel-header>
                Bring up an access point on the device when it can't reach the configured WiFi network.
              </mat-expansion-panel>
              <div class="field">
                <div class="lab">Power Save Mode <mat-icon class="ext">open_in_new</mat-icon></div>
                <div class="desc">The power save mode for the WiFi interface.</div>
                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
                  <mat-select value="NONE"><mat-option value="NONE">NONE</mat-option><mat-option value="LIGHT">LIGHT</mat-option><mat-option value="HIGH">HIGH</mat-option></mat-select>
                </mat-form-field>
              </div>
              <div class="field">
                <div class="lab">Output Power <mat-icon class="ext">open_in_new</mat-icon></div>
                <div class="desc">TX power of the WiFi interface, 8.5 dB to 20.5 dB.</div>
                <div class="row">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow"><input matInput value="13" /></mat-form-field>
                  <mat-form-field appearance="outline" subscriptSizing="dynamic" class="unit"><mat-select value="dB"><mat-option value="dB">dB</mat-option></mat-select></mat-form-field>
                </div>
              </div>
              <mat-slide-toggle>Show advanced settings (19)</mat-slide-toggle>
              <div class="autos">
                <span class="lab">Automations</span><span class="sp"></span>
                <button mat-flat-button class="small"><mat-icon>add</mat-icon> Add automation</button>
              </div>
              <div class="empty">No automations defined yet.</div>
              <div class="del"><button mat-flat-button class="danger"><mat-icon>delete</mat-icon> Delete section</button></div>
            </div>
          }
          @if (layout() !== 'form') {
            <div class="yaml mono">
              @for (l of lines; track $index) {
                <div class="ln" [class.hl]="l.hl"><span class="no">{{ $index + 1 }}</span><span class="code">@for (s of l.segs; track $index) {<span [class]="s.c">{{ s.t }}</span>}</span></div>
              }
            </div>
          }
        </div>
        <div class="foot">
          <button mat-stroked-button class="sq"><mat-icon>more_vert</mat-icon></button>
          <button mat-stroked-button class="inst"><mat-icon>upload</mat-icon> Install</button>
          <button mat-flat-button class="save"><mat-icon>save</mat-icon> Save</button>
        </div>
      </section>
    </div>
  `,
  styleUrl: './editor.scss',
})
export class Editor implements AfterViewInit {
  private readonly dialog = inject(MatDialog);
  private readonly q = new URLSearchParams(location.search);
  protected readonly open = signal(this.q.get('open') ?? 'core');
  protected readonly section = signal(this.q.get('section') ?? 'wifi');
  protected readonly layout = signal<Layout>((this.q.get('layout') as Layout) ?? 'split');
  protected readonly core: Tile[] = [
    { key: 'core', icon: 'home', title: 'ESPHome Core', sub: 'demo-device' },
    { key: 'esp32', icon: 'memory', title: 'ESP32 Platform' },
    { key: 'logger', icon: 'article', title: 'Logger' },
    { key: 'api', icon: 'api', title: 'Native API' },
    { key: 'ota', icon: 'cloud_download', title: 'OTA Updates' },
    { key: 'wifi', icon: 'wifi', title: 'WiFi' },
  ];
  protected readonly lines = YAML.split('\n').map((l, i) => ({ segs: seg(l), hl: i >= 16 && i <= 19 }));

  ngAfterViewInit() {
    if (this.q.get('dialog') === 'add') queueMicrotask(() => this.addDialog());
  }
  protected addDialog() {
    this.dialog.open(AddConfigDialog, { width: '860px', maxWidth: '92vw', panelClass: 'cfg-dialog' });
  }
}
