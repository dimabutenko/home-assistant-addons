import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ApiClient } from '../api/api';
import { maskSecretsText, validSecretName } from '../device/secrets';
import { Confirm } from '../shared/confirm-dialog';
import { GroupHeader } from '../shared/group-header';
import { Notify } from '../shared/notify.service';

/** The Secrets page (`#/secrets`): add / delete a secret and view or edit the raw `secrets.yaml`. */
@Component({
  selector: 'app-secrets',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, GroupHeader],
  templateUrl: './secrets.html',
  styleUrl: './secrets.scss',
})
export class SecretsPage {
  private readonly api = inject(ApiClient);
  private readonly confirm = inject(Confirm);
  private readonly notify = inject(Notify);

  protected readonly names = signal<string[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  /** The file as stored; kept in memory only while this page lives. `null` = not readable. */
  private readonly raw = signal<string | null>(null);
  protected readonly shown = signal(false);
  protected readonly edit = signal('');
  protected readonly msg = signal<{ text: string; bad: boolean }>({ text: '', bad: false });
  protected readonly newName = signal('');
  protected readonly newValue = signal('');
  protected readonly busy = signal(false);

  protected readonly dirty = computed(() => this.shown() && this.raw() !== null && this.edit() !== this.raw());
  protected readonly fileText = computed(() => {
    const raw = this.raw() ?? '';
    return this.shown() ? this.edit() : maskSecretsText(raw);
  });
  protected readonly fileReadable = computed(() => this.raw() !== null);
  protected readonly nameOk = computed(() => this.newName() === '' || validSecretName(this.newName()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.wipe());
    void this.load();
  }

  private wipe(): void {
    this.raw.set(null);
    this.edit.set('');
    this.shown.set(false);
    this.newValue.set('');
  }

  private say(text: string, bad = false): void {
    this.msg.set({ text, bad });
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.names.set(await this.api.secretNames());
    } catch (e) {
      this.loadError.set(e instanceof Error ? e.message : String(e));
      this.loading.set(false);
      return;
    }
    await this.readFile();
    this.loading.set(false);
  }

  private async readFile(): Promise<void> {
    try {
      const text = await this.api.secretsFile();
      this.raw.set(text);
      this.edit.set(text);
    } catch (e) {
      this.raw.set(null);
      this.shown.set(false);
      this.say(`Cannot read the secrets file: ${e instanceof Error ? e.message : String(e)}`, true);
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.names.set(await this.api.secretNames());
    } catch {
      /* keep the list we have */
    }
    await this.readFile();
  }

  protected toggleShown(): void {
    if (this.shown()) {
      if (this.dirty()) return; // unsaved edits: Revert or Save first
      this.shown.set(false);
    } else {
      this.edit.set(this.raw() ?? '');
      this.shown.set(true);
    }
    this.say('');
  }

  protected revert(): void {
    this.edit.set(this.raw() ?? '');
    this.say('');
  }

  protected async saveFile(): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.putSecretsFile(this.edit());
    } catch (e) {
      this.say(`Not saved: ${e instanceof Error ? e.message : String(e)}`, true);
      return;
    } finally {
      this.busy.set(false);
    }
    await this.refresh();
    this.say('Saved.');
  }

  protected async add(): Promise<void> {
    const name = this.newName();
    if (!validSecretName(name)) {
      this.say('The name may only contain letters, digits and underscores (max 64; "file" is reserved).', true);
      return;
    }
    if (this.newValue() === '') {
      this.say('Enter a value.', true);
      return;
    }
    if (this.dirty()) {
      this.say('Save or revert the edits of the file first.', true);
      return;
    }
    if (this.names().includes(name) && !(await this.confirm.ask({ title: 'Replace secret?', message: `A secret named "${name}" exists. Replace its value?`, confirm: 'Replace' }))) return;
    this.busy.set(true);
    try {
      await this.api.putSecret(name, this.newValue());
    } catch (e) {
      this.say(`Not saved: ${e instanceof Error ? e.message : String(e)}`, true);
      return;
    } finally {
      this.busy.set(false);
    }
    this.newName.set('');
    this.newValue.set('');
    await this.refresh();
    this.say(`Secret "${name}" saved.`);
  }

  protected async remove(name: string): Promise<void> {
    if (this.dirty()) {
      this.say('Save or revert the edits of the file first.', true);
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Delete secret?',
      message: `Delete "${name}"? Devices that use it will stop validating and building until it is stored again.`,
      confirm: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await this.api.deleteSecret(name);
    } catch (e) {
      this.notify.error(`Not deleted: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    await this.refresh();
    this.say(`Secret "${name}" deleted.`);
  }

  /** Leave guard (see the route). */
  async canLeave(): Promise<boolean> {
    if (!this.dirty()) return true;
    return this.confirm.ask({ title: 'Discard changes?', message: 'The secrets file has unsaved changes.', confirm: 'Discard', danger: true });
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onUnload(e: BeforeUnloadEvent): void {
    if (this.dirty()) e.preventDefault();
  }

  protected onEdit(e: Event): void {
    this.edit.set((e.target as HTMLTextAreaElement).value);
  }
}
