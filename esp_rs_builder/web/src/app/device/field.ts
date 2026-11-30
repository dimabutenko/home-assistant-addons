import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FormContext, setValue } from './form-context';
import { Cfg, Field, fieldPath, isSecretRef, parseSecretText, secretText } from './model';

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
}
