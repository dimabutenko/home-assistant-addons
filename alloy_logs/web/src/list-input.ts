// A list of a field as chips. The value stays the text with commas between the items that the model reads and writes.
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatChipsModule } from '@angular/material/chips';
import type { MatChipInputEvent } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { Help } from './help.ts';
import { Icon } from './icon.ts';
import type { Tip } from './tooltip.ts';

const split = (text: string) => text.split(',').map((item) => item.trim()).filter(Boolean);
const ENTER = 13;

@Component({
  selector: 'app-list',
  imports: [Help, Icon, MatChipsModule, MatFormFieldModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-form-field subscriptSizing="dynamic" floatLabel="always">
      <mat-label>{{ label() }}</mat-label>
      <mat-chip-grid #grid [disabled]="disabled()" [attr.aria-label]="name()">
        @for (item of items(); track $index; let i = $index) {
          <mat-chip-row (removed)="remove(i)">{{ item }}
            <button matChipRemove type="button" [attr.aria-label]="'Remove ' + item"><app-icon name="close" /></button>
          </mat-chip-row>
        }
      </mat-chip-grid>
      <input [matChipInputFor]="grid" matChipInputAddOnBlur [matChipInputSeparatorKeyCodes]="keys" spellcheck="false"
        [attr.aria-label]="name() + ': add'" [placeholder]="disabled() ? '' : 'Enter or a comma adds'"
        (matChipInputTokenEnd)="end($event)" (input)="typed($any($event.target))">
      <app-help matSuffix [tip]="hint()" [about]="name()" />
    </mat-form-field>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    mat-form-field { width: 100%; }
    mat-chip-row { --icon-size: 18px; }
  `,
})
export class ListInput {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly hint = input.required<Tip>();
  readonly text = input.required<string>();
  readonly disabled = input(false);
  readonly changed = output<string>();
  protected readonly keys = [ENTER];
  protected readonly items = computed(() => split(this.text()));

  private add(items: string[]) {
    if (items.length) this.changed.emit([...this.items(), ...items].join(', '));
  }

  // By the text, not by the key: a comma has another key code on some layouts, and it also comes with a paste.
  protected typed(element: HTMLInputElement) {
    const parts = element.value.split(',');
    if (parts.length === 1) return;
    element.value = parts.pop()!.trimStart();
    this.add(split(parts.join(',')));
  }

  protected end(event: MatChipInputEvent) {
    this.add(split(event.value));
    event.chipInput.clear();
  }

  protected remove(at: number) {
    this.changed.emit(this.items().filter((_, i) => i !== at).join(', '));
  }
}
