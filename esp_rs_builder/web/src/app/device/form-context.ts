import { Injectable, signal } from '@angular/core';
import { Cfg, Diag, Model, idsOf } from './model';
import type { Comp } from './model';
import type { BoardSchema } from '../api/types';

/**
 * State shared by the recursive form fields of one device page. The model is edited in place (as in the old UI);
 * `rev` is bumped after every change so fields re-read their values.
 */
@Injectable()
export class FormContext {
  readonly rev = signal(0);
  readonly secretNames = signal<string[]>([]);
  readonly diagnostics = signal<Map<string, Diag[]>>(new Map());
  model: Model = { board: '', name: '', sections: {}, extra: {} };
  components: Comp[] = [];
  board: BoardSchema | null = null;
  /** Set by the page: regenerate the YAML text from the model. */
  onChange: () => void = () => undefined;
  /** Set by the page: the YAML text as it is now (a picker checks it did not change during a request). */
  currentText: () => string = () => '';

  changed(): void {
    this.rev.update((n) => n + 1);
    this.onChange();
  }

  idsFor(target: string): string[] {
    return idsOf(this.model, this.components, target);
  }

  /** Board label of a GPIO (e.g. `D4`), when the board schema has one. */
  pinLabel(gpio: unknown): string {
    if (typeof gpio !== 'number') return '';
    const pin = this.board?.pins?.find((p) => p.gpio === gpio);
    return pin?.label ?? '';
  }

  messages(path: string): Diag[] {
    return this.diagnostics().get(path) ?? [];
  }
}

export function setValue(obj: Cfg, key: string, value: unknown): void {
  if (value === undefined || value === '') delete obj[key];
  else obj[key] = value;
}
