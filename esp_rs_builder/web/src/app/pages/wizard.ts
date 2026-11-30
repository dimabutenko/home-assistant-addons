import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { ApiClient, ApiError } from '../api/api';
import { BoardSchema } from '../api/types';
import { Notify } from '../shared/notify.service';
import { GroupHeader } from '../shared/group-header';
import { idProblem } from './dashboard-logic';
import {
  MAX_IMPORT_BYTES,
  WIFI_PASSWORD_SECRET,
  WIFI_SSID_SECRET,
  WifiSecrets,
  chipsOf,
  filterBoards,
  freeSecretName,
  idFromFileName,
  moreInfoUrl,
  sectionsOf,
  shortDescription,
  starterYaml,
  typedId,
  wifiProblem,
} from './wizard-logic';

export type Step = 'start' | 'board' | 'name' | 'wifi';
type WifiMode = 'existing' | 'new';

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong');

/** Shown after creating a device; the device page of task 25 will open it in the editor instead. */
@Component({
  selector: 'app-created-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Device created</h2>
    <mat-dialog-content>
      <p class="note">The editor arrives with the device page; this is the stored file.</p>
      <pre class="yaml mono" data-testid="created-yaml">{{ data.yaml }}</pre>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button [mat-dialog-close]="true">Go to devices</button>
    </mat-dialog-actions>
  `,
  styles: `
    .note { margin: 0 0 8px; color: var(--ui-muted); font-size: var(--ui-text-min); }
    .yaml { margin: 0; padding: 12px; overflow: auto; background: var(--ui-panel-2); border-radius: 8px; font-size: var(--ui-text-min); }
  `,
})
export class CreatedDialog {
  protected readonly data = inject<{ yaml: string }>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'app-wizard',
  imports: [
    GroupHeader,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    NgTemplateOutlet,
    RouterLink,
  ],
  templateUrl: './wizard.html',
  styleUrl: './wizard.scss',
})
export class Wizard {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);

  protected readonly step = signal<Step>('start');
  protected readonly importing = signal(false);
  protected readonly boards = signal<BoardSchema[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly loaded = signal(false);
  protected readonly existing = signal<string[]>([]);
  protected readonly secretNames = signal<string[]>([]);

  // Board picker
  protected readonly q = signal('');
  protected readonly chip = signal('');
  protected readonly chips = computed(() => chipsOf(this.boards()));
  protected readonly sections = computed(() => sectionsOf(filterBoards(this.boards(), this.q(), this.chip())));
  protected readonly matches = computed(() => this.sections().featured.length + this.sections().other.length);

  // Name
  protected readonly board = signal<BoardSchema | null>(null);
  protected readonly id = signal('');
  protected readonly importedYaml = signal<string | null>(null);
  protected readonly importedName = signal('');
  protected readonly dragging = signal(false);
  protected readonly importError = signal<string | null>(null);
  protected readonly idProblem = computed(() => idProblem(this.id(), this.existing()));

  // Wi-Fi
  protected readonly wifiMode = signal<WifiMode>('new');
  protected readonly ssidSecret = signal('');
  protected readonly passwordSecret = signal('');
  protected readonly ssid = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly wifiError = computed(() =>
    this.wifiMode() === 'new'
      ? wifiProblem(this.ssid(), this.password())
      : this.ssidSecret() && this.passwordSecret()
        ? null
        : 'Pick a secret for the network name and one for the password',
  );
  protected readonly busy = signal(false);

  /** True when the board has no Wi-Fi step (the chip has no Wi-Fi) or the file is imported as is. */
  protected readonly hasWifiStep = computed(() => !this.importing() && this.board()?.wifi !== false);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [boards, devices] = await Promise.all([this.api.boards(), this.api.devices()]);
      this.boards.set(boards);
      this.existing.set(devices.map((d) => d.id));
    } catch (e) {
      this.loadError.set(message(e));
    } finally {
      this.loaded.set(true);
    }
  }

  protected val(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected short = shortDescription;
  protected link = moreInfoUrl;

  protected title(): string {
    switch (this.step()) {
      case 'start':
        return 'How would you like to create your project?';
      case 'board':
        return 'Select your board';
      case 'name':
        return this.importing() ? 'Import a device' : 'Name your device';
      case 'wifi':
        return 'Connect to Wi-Fi';
    }
  }

  protected back(): void {
    switch (this.step()) {
      case 'start':
        void this.router.navigate(['/']);
        break;
      case 'board':
        this.step.set('start');
        break;
      case 'name':
        this.step.set(this.importing() ? 'start' : 'board');
        break;
      case 'wifi':
        this.step.set('name');
        break;
    }
  }

  protected startNew(): void {
    this.importing.set(false);
    this.step.set('board');
  }

  protected pick(b: BoardSchema): void {
    this.board.set(b);
    this.step.set('name');
  }

  // ---- import

  protected async onFiles(files: FileList | null | undefined): Promise<void> {
    this.dragging.set(false);
    this.importError.set(null);
    if (!files?.length) return;
    if (files.length > 1) return void this.importError.set('Import one file at a time');
    const file = files[0];
    if (!/\.ya?ml$/i.test(file.name)) return void this.importError.set('Choose a .yaml or .yml file');
    if (file.size > MAX_IMPORT_BYTES) return void this.importError.set('The file is larger than 8 MiB');
    this.importedYaml.set(await file.text());
    this.importedName.set(file.name);
    this.importing.set(true);
    this.board.set(null);
    this.id.set(idFromFileName(file.name));
    this.step.set('name');
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    void this.onFiles(e.dataTransfer?.files);
  }

  protected onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(true);
  }

  // ---- name -> wifi -> create

  protected async next(): Promise<void> {
    if (this.idProblem() !== null) return;
    if (!this.hasWifiStep()) return this.create(null);
    this.step.set('wifi');
    try {
      const names = await this.api.secretNames();
      this.secretNames.set(names);
      // Prefer the usual names when they exist, so a second device reuses the same network.
      if (names.includes(WIFI_SSID_SECRET) && names.includes(WIFI_PASSWORD_SECRET) && !this.ssidSecret()) {
        this.wifiMode.set('existing');
        this.ssidSecret.set(WIFI_SSID_SECRET);
        this.passwordSecret.set(WIFI_PASSWORD_SECRET);
      } else if (!names.length) {
        this.wifiMode.set('new');
      }
    } catch {
      this.secretNames.set([]);
    }
  }

  protected skipWifi(): Promise<void> {
    return this.create(null);
  }

  protected useWifi(): Promise<void> {
    return this.create('wifi');
  }

  private async create(wifi: 'wifi' | null): Promise<void> {
    if (this.busy() || this.idProblem() !== null) return;
    this.busy.set(true);
    try {
      // Re-read: another tab may have taken the name since the wizard opened.
      const fresh = (await this.api.devices()).map((d) => d.id);
      this.existing.set(fresh);
      if (fresh.includes(this.id())) {
        this.step.set('name');
        return;
      }
      let secrets: WifiSecrets | null = null;
      if (wifi) {
        secrets =
          this.wifiMode() === 'existing'
            ? { ssid: this.ssidSecret(), password: this.passwordSecret() }
            : await this.storeNewSecrets();
      }
      const yaml = this.importing() ? (this.importedYaml() ?? '') : starterYaml({ id: this.id(), board: this.board() as BoardSchema, wifi: secrets });
      await this.api.saveDevice(this.id(), yaml);
      this.password.set('');
      this.ssid.set('');
      const id = this.id();
      const ref = this.dialog.open(CreatedDialog, { width: '560px', data: { yaml } });
      await new Promise<void>((res) => ref.afterClosed().subscribe(() => res()));
      void this.router.navigate(['/'], { queryParams: {} });
      this.notify.info(`Created ${id}`);
    } catch (e) {
      this.notify.error(message(e));
    } finally {
      this.busy.set(false);
    }
  }

  /** New credentials go to the secrets store under names that are free; existing secrets are never overwritten. */
  private async storeNewSecrets(): Promise<WifiSecrets> {
    const names = await this.api.secretNames();
    const ssid = freeSecretName(WIFI_SSID_SECRET, names);
    const password = freeSecretName(WIFI_PASSWORD_SECRET, [...names, ssid]);
    await this.api.putSecret(ssid, this.ssid());
    await this.api.putSecret(password, this.password());
    return { ssid, password };
  }

  protected setId(text: string): void {
    this.id.set(typedId(text));
  }
}
