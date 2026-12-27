// The page of a loki.process: its stages as one list in file order. A stage.match can be opened.
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { StageData } from './model/api.ts';
import type { Item } from './model/chain.ts';
import { BUTTONS } from './model/controls.ts';
import { createStage, dropsByReason, STAGES } from './model/stage.ts';
import type { Stage } from './model/stage.ts';
import { Data } from './data.ts';
import { Editor } from './editor.ts';
import { TipFor } from './tooltip.ts';

interface Row {
  key: number;
  stage: Stage;
  depth: number;
  /** Of a stage.match: whether its stages are listed. */
  open?: boolean;
  /** All its lines in one; empty without one. */
  comment: string;
  count?: string;
  added: boolean;
  dropped?: string;
  drops: boolean;
}

@Component({
  selector: 'app-stages',
  imports: [MatButtonModule, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stages' },
  template: `
    <h2>{{ heading() }}</h2>
    <p class="debug-link"><a [href]="'#/debug/' + editor.componentId()">Debugger: walk real lines through the stages</a></p>
    <ul>
      @for (row of rows(); track row.key) {
        <li class="row" [class.selected]="row.key === selected()">
          <div class="stage group-{{ group_(row.stage) }}" [style.margin-left.px]="row.depth * 24">
            @if (row.open !== undefined) {
              <button type="button" class="arrow" [attr.aria-expanded]="row.open"
                [attr.aria-label]="'Inner stages of ' + row.stage.title + (row.comment && ', ' + row.comment)"
                (click)="toggle(row.key)">{{ row.open ? '▾' : '▸' }}</button>
            } @else { <span class="arrow"></span> }
            <button type="button" class="pick" [appTip]="row.comment" [attr.aria-current]="row.key === selected()"
              (click)="picked.emit(row.key)">
              <span class="text">
                <strong>{{ row.stage.title }}</strong>
                @if (row.comment) { <span class="comment">{{ row.comment }}</span> }
              </span>
              <span class="meta">
                @if (row.added) { <span>new, not saved</span> }
                @if (row.drops) { <span>drops lines</span> }
                @if (row.count) { <span>{{ row.count }}</span> }
                @if (row.dropped) { <span>{{ row.dropped }}</span> }
              </span>
            </button>
          </div>
        </li>
      }
    </ul>
    @if (!stages().length) { <p class="where">No stages: the lines pass as they are.</p> }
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
  /** The open matches. */
  private readonly opened = linkedSignal({ source: () => this.editor.componentId(), computation: () => new Set<number>() });

  /** The stages of the tree with the pending changes; an added one tells what its text has. */
  protected readonly stages = computed(() => {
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

  protected readonly rows = computed<Row[]>(() => {
    const stages = this.stages();
    const counted = dropsByReason(stages);
    const lines = this.dropped();
    const opened = this.opened();
    const rows = (list: Stage[], depth: number): Row[] => list.flatMap((stage) => {
      const match = stage.data.type === 'match';
      const open = match ? opened.has(stage.data.start) : undefined;
      const reason = stage.data.start < 0 ? undefined : stage.dropReason();
      const shared = reason === undefined ? 0 : counted[reason];
      const n = stage.children.length;
      const row: Row = {
        key: stage.data.start, stage, depth, open,
        comment: stage.data.comment.replace(/\s+/g, ' ').trim(),
        count: match && n ? `${n} ${n === 1 ? 'stage' : 'stages'}` : undefined,
        added: stage.data.start < 0,
        drops: match && stage.values()['action']?.text === 'drop',
        dropped: lines && reason !== undefined
          ? `${this.number(lines[reason] ?? 0)} dropped${shared > 1 ? `, ${shared} stages` : ''}` : undefined,
      };
      return open ? [row, ...rows(stage.children, depth + 1)] : [row];
    });
    return rows(stages, 0);
  });

  protected number(value: number) {
    return value.toLocaleString('en-US');
  }

  protected group_(stage: Stage) {
    return STAGES[stage.data.type]?.group?.toLowerCase() ?? 'other';
  }

  protected toggle(key: number) {
    this.opened.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** Lists the inner stages of a match. */
  open(key: number) {
    if (!this.opened().has(key)) this.toggle(key);
  }
}
