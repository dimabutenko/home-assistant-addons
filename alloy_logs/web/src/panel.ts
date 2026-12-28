// The side panel of a component: its form, its text, or the editor of the text.
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import type { FileData } from './model/api.ts';
import { createComponent } from './model/component.ts';
import { BUTTONS } from './model/controls.ts';
import { explain } from './model/explain.ts';
import type { Component as Found } from './model/graph.ts';
import { components } from './model/graph.ts';
import { Data } from './data.ts';
import { Running } from './detail.ts';
import { Editor } from './editor.ts';
import { BlockForm, TextForm } from './forms.ts';
import { Side } from './side.ts';
import { TipFor } from './tooltip.ts';
import { Unsaved } from './unsaved.ts';

/** Removes the indentation that the block has inside its file (the first line starts at the block itself). */
function dedent(raw: string): string {
  const lines = raw.split('\n');
  const indent = /^[ \t]*/.exec(lines[lines.length - 1])![0];
  return lines.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n');
}

/** The text of a component, read-only. The parts that can be explained are underlined and say what they are. */
@Component({
  selector: 'app-source',
  imports: [TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<pre>@for (part of parts(); track $index) {<span [class.term]="part.hint" [appTip]="part.hint" [attr.tabindex]="part.hint ? 0 : null">{{ part.text }}</span>}</pre>`,
})
export class Source {
  readonly raw = input.required<string>();
  protected readonly parts = computed(() => {
    const text = dedent(this.raw());
    let at = 0;
    const parts: { text: string; hint?: string }[] = [];
    for (const { from, to, hint } of explain(text)) {
      parts.push({ text: text.slice(at, from) }, { text: text.slice(from, to), hint });
      at = to;
    }
    parts.push({ text: text.slice(at) });
    return parts;
  });
}

interface Opened {
  file: FileData;
  component: Found;
}

type View = 'form' | 'source' | 'edit';

/** The page makes a new one for another component. */
@Component({
  selector: 'app-panel',
  imports: [Running, BlockForm, MatButtonModule, MatButtonToggleModule, Side, Source, TextForm, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-side [heading]="componentId()" [where]="where()" [hint]="block()?.hint" (closed)="closed.emit()">
      @if (opened(); as at) {
        <!-- Hidden, not removed: the form must not move under an open list on the first change. -->
        <div class="views" [class.concealed]="unsaved.dirty()">
          @if (block()!.configurable) {
            <mat-button-toggle-group class="view" aria-label="View" hideSingleSelectionIndicator
              [value]="view() === 'form' ? 'form' : 'code'" (change)="chosen.set($event.value === 'form' ? 'form' : 'source')">
              <mat-button-toggle value="form">{{ form.label }}</mat-button-toggle>
              <mat-button-toggle value="code">{{ source.label }}</mat-button-toggle>
            </mat-button-toggle-group>
          }
          @if (view() === 'source' && editable()) {
            <button mat-stroked-button type="button" class="edit" [appTip]="edit.hint('')" (click)="chosen.set('edit')">{{ edit.label }}</button>
          }
        </div>
        @if (pending()) { <p class="where">Save or discard the pending changes to edit saved text.</p> }
        @for (version of [at.file.hash]; track version) {
          @switch (view()) {
            @case ('form') {
              <app-block-form [file]="at.file" [block]="block()!" [editable]="editable()" (cancelled)="closed.emit()"
                (saved)="saved.emit($event)" (reload)="reload.emit()" />
            }
            @case ('edit') {
              <app-text-form [file]="at.file" [element]="at.component" (cancelled)="chosen.set('source')" (saved)="saved.emit($event)"
                (reload)="reload.emit()" />
            }
            @default {
              @if (at.component.comment) { <p class="comment">{{ at.component.comment }}</p> }
              <app-source [raw]="at.component.raw" />
            }
          }
        }
        @if (view() !== 'edit' && !unsaved.dirty()) { <app-running [componentId]="componentId()" /> }
        @if (editable() && view() !== 'edit' && !unsaved.dirty()) {
          <div class="delete-row">
            <button matButton="outlined" type="button" class="delete" [appTip]="delete.hint('')" (click)="remove.emit()">
              {{ delete.label }}</button>
          </div>
        }
      } @else {
        <p>{{ componentId() }} is not in the files any more.</p>
      }
    </app-side>
  `,
})
export class Panel {
  readonly componentId = input.required<string>();
  readonly closed = output<void>();
  /** The component is to be deleted. */
  readonly remove = output<void>();
  /** The names of the saved files. */
  readonly saved = output<string>();
  readonly reload = output<void>();
  protected readonly unsaved = inject(Unsaved);
  private readonly data = inject(Data);
  protected readonly form = BUTTONS.form;
  protected readonly source = BUTTONS.source;
  protected readonly edit = BUTTONS.edit;
  protected readonly delete = BUTTONS.deleteComponent;

  private readonly found = computed(() => {
    for (const file of this.data.pipeline()?.files ?? []) {
      const component = components({ files: [file] }).find((c) => c.id === this.componentId());
      if (component) return { file, component };
    }
    return undefined;
  });
  // The component with the file version the input is based on: unsaved input keeps it, whatever is read meanwhile.
  protected readonly opened = linkedSignal<{ found?: Opened; dirty: boolean }, Opened | undefined>({
    source: () => ({ found: this.found(), dirty: this.unsaved.dirty() }),
    computation: ({ found, dirty }, previous) => {
      const old = previous?.value;
      return old && (dirty || old.file.hash === found?.file.hash) ? old : found;
    },
  });
  protected readonly block = computed(() => {
    const at = this.opened();
    return at && createComponent(at.component);
  });
  private readonly editor = inject(Editor);
  protected readonly pending = computed(() => !!this.editor.changed());
  protected readonly editable = computed(() => this.editor.editable());
  protected readonly chosen = signal<View | undefined>(undefined);
  protected readonly where = computed(() => {
    const at = this.opened();
    return at ? `${at.component.file}:${at.component.line}` : '';
  });
  protected readonly view = computed<View>(() => {
    const chosen = this.chosen() ?? (this.block()?.configurable ? 'form' : 'source');
    return chosen === 'edit' && !this.editable() ? 'source' : chosen;
  });
}
