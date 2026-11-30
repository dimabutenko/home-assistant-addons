import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ApiClient } from '../api/api';
import { FormContext, setValue } from './form-context';
import { Cfg, Field, fieldPath, isSecretRef, parseSecretText, secretText } from './model';
import { moveToSecret, suggestSecretName, validSecretName } from './secrets';

const NEW_SECRET = '\u0000new';

/** One schema-driven form field; objects render their children with the same component. */
@Component({
  selector: 'app-field',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatSlideToggleModule],
  templateUrl: './field.html',
  styleUrl: './field.scss',
})
export class FieldView {
  readonly f = input.required<Field>();
  readonly obj = input.required<Cfg>();
  /** Path of the parent (`sensor[0]`); the field's own path is `parent.key`. */
  readonly parent = input.required<string>();
  protected readonly ctx = inject(FormContext);
  private readonly api = inject(ApiClient);

  protected readonly NEW = NEW_SECRET;
  protected readonly creating = signal(false);
  protected readonly newName = signal('');
  protected readonly newValue = signal('');
  protected readonly secretMsg = signal('');
  protected readonly secretBusy = signal(false);

  protected readonly path = computed(() => fieldPath(this.parent(), this.f().key));

  /** Current value; reading `rev` makes the template follow in-place model edits. */
  protected value(): unknown {
    this.ctx.rev();
    return this.obj()[this.f().key];
  }

  protected text(): string {
    const v = this.value();
    if (isSecretRef(v)) return secretText(v);
    return v === undefined || v === null ? '' : String(v);
  }

  protected placeholder(): string {
    const d = this.f().default;
    return d !== undefined ? `default: ${d}` : '';
  }

  protected hint(): string {
    const f = this.f();
    if (f.kind === 'pin') {
      const label = this.ctx.pinLabel(this.value());
      return label ? `Board pin ${label}` : (f.description ?? '');
    }
    return f.description ?? '';
  }

  protected messages() {
    this.ctx.rev();
    return this.ctx.messages(this.path());
  }

  protected firstError(): string {
    return this.messages()[0]?.message ?? '';
  }

  protected isOn(): boolean {
    return this.value() !== undefined && this.value() !== null;
  }

  protected children(): Field[] {
    return this.f().children ?? [];
  }

  /** The nested mapping; a required object that is missing is created empty (it only reaches the YAML on a change). */
  protected sub(): Cfg {
    const f = this.f();
    const o = this.obj();
    if (o[f.key] === undefined && f.required) o[f.key] = {};
    return o[f.key] ?? {};
  }

  protected toggleObject(on: boolean): void {
    const key = this.f().key;
    if (on) this.obj()[key] = {};
    else delete this.obj()[key];
    this.ctx.changed();
  }

  protected setText(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    const f = this.f();
    if (f.kind === 'secret') setValue(this.obj(), f.key, parseSecretText(raw) ?? raw);
    else setValue(this.obj(), f.key, raw);
    this.ctx.changed();
  }

  protected setNumber(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    setValue(this.obj(), this.f().key, raw === '' ? undefined : Number(raw));
    this.ctx.changed();
  }

  protected setBool(on: boolean): void {
    this.obj()[this.f().key] = on;
    this.ctx.changed();
  }

  protected setChoice(v: unknown): void {
    setValue(this.obj(), this.f().key, v);
    this.ctx.changed();
  }

  protected boolValue(): boolean {
    const v = this.value();
    return typeof v === 'boolean' ? v : (this.f().default ?? false);
  }

  /** A `!secret x` reference, or a value typed as `!secret` with a bad name (a literal that will not work). */
  protected isRef(): boolean {
    return isSecretRef(this.value());
  }

  protected badSecretText(): boolean {
    const v = this.value();
    return typeof v === 'string' && /^!\s*secret/i.test(v) && !parseSecretText(v);
  }

  protected pickSecret(name: string): void {
    if (name === NEW_SECRET) {
      this.newName.set(this.suggest());
      this.newValue.set('');
      this.secretMsg.set('');
      this.creating.set(true);
      return;
    }
    this.obj()[this.f().key] = { $secret: name };
    this.ctx.changed();
  }

  protected clear(): void {
    delete this.obj()[this.f().key];
    this.ctx.changed();
  }

  protected secretValue(): string {
    const v = this.value();
    return isSecretRef(v) ? String((v as { $secret: string }).$secret) : "";
  }

  /** `sensor[0].password` -> `sensor_password`: the base of a suggested secret name. */
  private suggest(): string {
    return suggestSecretName(this.path().replace(/\[\d+\]/g, ''), this.ctx.secretNames());
  }

  /** Fresh names from the server (never overwrite a secret that was added elsewhere). */
  private async refreshNames(): Promise<void> {
    try {
      this.ctx.secretNames.set(await this.api.secretNames());
    } catch {
      /* keep the list we have */
    }
  }

  protected cancelCreate(): void {
    this.creating.set(false);
    this.newValue.set('');
    this.secretMsg.set('');
  }

  protected async createSecret(): Promise<void> {
    const name = this.newName();
    if (!validSecretName(name)) {
      this.secretMsg.set('The name may only contain letters, digits and underscores (max 64).');
      return;
    }
    if (this.newValue() === '') {
      this.secretMsg.set('Enter a value.');
      return;
    }
    await this.store(name, this.newValue(), true);
  }

  /** "Move to secrets": store the literal under a suggested name, then write the reference instead. */
  protected async moveToSecrets(): Promise<void> {
    const literal = this.value();
    if (typeof literal !== 'string' || literal === '') return;
    this.secretBusy.set(true);
    try {
      await this.refreshNames();
      await this.store(this.suggest(), literal, false);
    } finally {
      this.secretBusy.set(false);
    }
  }

  private async store(name: string, value: string, mustBeNew: boolean): Promise<void> {
    const before = this.ctx.currentText();
    this.secretBusy.set(true);
    try {
      if (mustBeNew) {
        await this.refreshNames();
        if (this.ctx.secretNames().includes(name)) {
          this.secretMsg.set(`A secret named "${name}" already exists: pick it in the list or choose another name.`);
          return;
        }
      }
      try {
        await this.api.putSecret(name, value);
      } catch (e) {
        this.secretMsg.set(`Cannot store the secret: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      this.newValue.set('');
      await this.refreshNames();
      if (this.ctx.currentText() !== before) {
        // The YAML changed during the request: do not rewrite it from a stale model.
        this.secretMsg.set(`Stored as "${name}", but the YAML changed meanwhile; pick it again.`);
        return;
      }
      this.creating.set(false);
      this.secretMsg.set('');
      if (mustBeNew) this.obj()[this.f().key] = { $secret: name };
      else moveToSecret(this.obj(), this.f().key, name);
      this.ctx.changed();
    } finally {
      this.secretBusy.set(false);
    }
  }
}
