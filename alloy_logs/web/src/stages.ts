// The page of a loki.process: its stages as a list, in the sections of what they write. A stage.match can be opened.
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import type { StageData } from '../../ui/src/model/api.ts';
import type { Item } from '../../ui/src/model/chain.ts';
import { BUTTONS } from '../../ui/src/model/controls.ts';
import { mapRows } from '../../ui/src/model/fields.ts';
import { matchResult, resultText, sections } from '../../ui/src/model/sections.ts';
import { createStage, dropsByReason, STAGES } from '../../ui/src/model/stage.ts';
import type { Stage } from '../../ui/src/model/stage.ts';
import { Data } from './data.ts';
import { Editor } from './editor.ts';
import { TipFor } from './tooltip.ts';

interface Row {
  key: number;
  stage: Stage;
  depth: number;
  /** Of a stage.match: whether its stages are listed. */
  open?: boolean;
  /** Of a closed stage.match. */
  result?: string;
  count?: string;
  summary: string;
  dropped?: string;
  /** By level of the branch rail: whether its line ends at this row. */
  ends: boolean[];
}

interface Group {
  title: string;
  names: string;
  rows: Row[];
}

@Component({
  selector: 'app-stages',
  imports: [MatButtonModule, MatButtonToggleModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stages' },
  template: `
    <div class="bar">
      <h2>{{ heading() }}</h2>
      <mat-button-toggle-group hideSingleSelectionIndicator aria-label="The inner stages of every match" [value]="expanded()"
        (change)="expand($event.value)">
        <mat-button-toggle [value]="false">Collapsed</mat-button-toggle>
        <mat-button-toggle [value]="true">Expanded</mat-button-toggle>
      </mat-button-toggle-group>
    </div>
    @for (group of groups(); track $index) {
      <h3><b>{{ group.title }}</b> <span>{{ group.names }}</span></h3>
      <ul>
        @for (row of group.rows; track row.key) {
          <li class="row" [class.rail]="expanded()" [class.selected]="row.key === selected()">
            @if (expanded()) {
              <span class="lines" aria-hidden="true">
                @for (end of row.ends; track $index) { <i [class.branch]="$index" [class.end]="end"></i> }
                @if (row.open && row.stage.children.length) { <i class="branch fork"></i> }
                <b class="dot group-{{ group_(row.stage) }}" [style.left.px]="row.depth * 20 + 3"></b>
              </span>
            }
            <div class="stage group-{{ group_(row.stage) }}" [style.margin-left.px]="expanded() ? 0 : row.depth * 24">
              @if (row.open !== undefined) {
                <button type="button" class="arrow" [attr.aria-expanded]="row.open" [attr.aria-label]="'Inner stages of ' + row.summary"
                  (click)="toggle(row.key)">{{ row.open ? '▾' : '▸' }}</button>
              } @else { <span class="arrow"></span> }
              <button type="button" class="pick" [attr.aria-current]="row.key === selected()" (click)="picked.emit(row.key)">
                <strong>{{ row.stage.title }}</strong>
                <span class="what">{{ row.summary }}</span>
                @if (row.result) { <span class="result">→ {{ row.result }}</span> }
                @if (row.count) { <span class="count">{{ row.count }}</span> }
                @if (row.dropped) { <span class="drops">{{ row.dropped }}</span> }
              </button>
            </div>
          </li>
        }
      </ul>
    } @empty {
      <p class="where">No stages: the lines pass as they are.</p>
    }
    @if (editor.operable()) {
      <button mat-stroked-button type="button" class="add-stage" [appTip]="addStage.hint('')" (click)="add.emit()">
        + {{ addStage.label }}</button>
    }
    @if (reasons().length) {
      <section class="reasons">
        <h3><b>Dropped lines since the start of Alloy</b></h3>
        <dl>@for (reason of reasons(); track reason[0]) { <div><dt>{{ reason[0] }}</dt><dd>{{ number(reason[1]) }}</dd></div> }</dl>
      </section>
    }
  `,
})
export class Stages {
  /** The key of the stage that the side panel shows. */
  readonly selected = input<number | undefined>(undefined);
  readonly picked = output<number>();
  readonly add = output<void>();
  protected readonly editor = inject(Editor);
  private readonly data = inject(Data);
  protected readonly addStage = BUTTONS.addStage;

  protected readonly heading = computed(() => {
    const block = this.editor.opened()?.block.data;
    return block ? `${block.name} "${block.label}"` : '';
  });
  protected readonly expanded = signal(false);
  /** The matches that are not as the switch says. */
  private readonly toggled = linkedSignal({ source: () => this.editor.componentId(), computation: () => new Set<number>() });

  /** The stages of the tree with the pending changes; an added one tells what its text has. */
  private readonly stages = computed(() => {
    const chain = this.editor.chain();
    if (!chain) return [];
    const stage = (item: Item): Stage => {
      const data = chain.blocks([item])[0] as StageData;
      const children = item.children.map(stage).map((s) => s.data);
      return createStage({ ...data, args: item.added?.args ?? data.args, stages: children });
    };
    return this.editor.tree().map(stage);
  });

  private readonly dropped = computed(() => {
    const now = this.data.samples().now;
    const id = this.editor.componentId();
    return now && id ? now.reasons?.[id] ?? {} : undefined;
  });
  protected readonly reasons = computed(() =>
    Object.entries(this.dropped() ?? {}).filter(([, n]) => n > 0).sort(([, a], [, b]) => b - a));

  protected readonly groups = computed<Group[]>(() => {
    const stages = this.stages();
    const counted = dropsByReason(stages);
    const lines = this.dropped();
    const rows = (list: Stage[], earlier: Stage[], depth: number, ends: boolean[], last: boolean): Row[] =>
      list.flatMap((stage, i) => {
        const before = [...earlier, ...list.slice(0, i)];
        const own = depth ? [...ends, last && i === list.length - 1] : [false];
        const match = stage.data.type === 'match';
        const open = match ? this.expanded() !== this.toggled().has(stage.data.start) : undefined;
        const reason = stage.data.start < 0 ? undefined : stage.dropReason();
        const shared = reason === undefined ? 0 : counted[reason];
        const n = stage.children.length;
        const row: Row = {
          key: stage.data.start, stage, depth, open, ends: own,
          // What a match does is in its result; the row names its selector only.
          summary: stage.data.start < 0 ? 'new, not saved' : match ? stage.values()['selector']?.text ?? '' : this.summary(stage),
          result: match && (!open || matchResult(stage, before).drops) ? resultText(matchResult(stage, before)) : undefined,
          count: match && !open && n ? `${n} ${n === 1 ? 'stage' : 'stages'}` : undefined,
          dropped: lines && reason !== undefined
            ? `${this.number(lines[reason] ?? 0)} dropped${shared > 1 ? `, ${shared} stages` : ''}` : undefined,
        };
        // The lines of the outer levels go on behind the inner ones.
        return open ? [row, ...rows(stage.children, before, depth + 1, own, i === list.length - 1)] : [row];
      });
    let done = 0;
    return sections(stages).map((section) => {
      const start = done;
      done += section.stages.length;
      return { title: section.title, names: section.names, rows: rows(section.stages, stages.slice(0, start), 0, [], false) };
    });
  });

  /** Names, or names with values, without the brackets and quotes of the text. */
  private summary(stage: Stage): string {
    const values = stage.values()['values'];
    return values && !values.expression
      ? mapRows(values.text).map(([name, value]) => (value ? `${name} = ${value}` : name)).join(', ') : stage.summary();
  }

  protected number(value: number) {
    return value.toLocaleString('en-US');
  }

  protected group_(stage: Stage) {
    return STAGES[stage.data.type]?.group?.toLowerCase() ?? 'other';
  }

  protected expand(all: boolean) {
    this.expanded.set(all);
    this.toggled.set(new Set());
  }

  protected toggle(key: number) {
    this.toggled.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** Lists the inner stages of a match. */
  open(key: number) {
    if (this.expanded() === this.toggled().has(key)) this.toggle(key);
  }
}
