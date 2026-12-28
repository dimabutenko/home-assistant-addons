// The debugger page of a loki.process: its recorded lines walked stage by stage, the line list right. In view A (flow) the
// stages are a chain on a canvas with what the current stage did below it; in view B (stepper) the stage tree is left and
// the current stage in the middle. Both begin with the path of the line: the source and the relabel rules.
import { CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import {
  afterRenderEffect, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, signal,
  untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { componentEdges, components } from './model/graph.ts';
import { readableName } from './model/block.ts';
import { createStage, STAGES } from './model/stage.ts';
import {
  chainOf, difference, ending, flatRows, hasBlocks, labelRows, labelText, lineGroups, nextMarked, ruleGroups, ruleText, SOURCE,
  stageRows, table, walk, walkRules,
} from './model/debug.ts';
import type { Condition, DebugBlock, Ending, Entry, Row, RuleGroup, RuleWalk, Step } from './model/debug.ts';
import { Data } from './data.ts';
import {
  blockId, blockNodes, blockPath, cardText, counts, flowLayout, frameId, linePath, outputText, OUTPUT, panels, pathNodes, rulePath, ruleStep,
} from './model/debug-flow.ts';
import { DebugData } from './debug-data.ts';
import { DebugFlow } from './debug-flow.ts';
import type { FlowCard } from './debug-flow.ts';
import { Source } from './panel.ts';
import { TipFor } from './tooltip.ts';

const MAX_SELECTED = 50;
/** Where the chosen view is kept. */
const VIEW = 'alloy-graph.debug.view';
/** The height of a line of the list. */
const ITEM = 52;

const REASONS: Record<string, string> = {
  '': 'stopped',
  timeout: 'stopped after 30 minutes',
  reloaded: 'stopped: the stages were reloaded',
  ended: 'stopped: Alloy closed the stream',
  format: 'stopped: the stream holds no steps',
  tooLong: 'stopped: a message of the stream is too long',
};

type View = 'flow' | 'stepper';

function storedView(): View {
  try {
    return localStorage.getItem(VIEW) === 'stepper' ? 'stepper' : 'flow';
  } catch {
    return 'flow';
  }
}

function clock(time: string): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return time;
  return `${date.toTimeString().slice(0, 8)}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

@Component({
  selector: 'app-debug',
  imports: [
    CdkFixedSizeVirtualScroll, CdkVirtualForOf, CdkVirtualScrollViewport, MatButtonModule, MatCheckboxModule,
    MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatSelectModule, DebugFlow, Source, TipFor,
  ],
  providers: [DebugData],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'debug', '(window:keydown)': 'key($event)' },
  template: `
    <div class="debug-bar">
      <mat-form-field subscriptSizing="dynamic" class="debug-component">
        <mat-label>Component</mat-label>
        <mat-select [value]="componentId()" (selectionChange)="switch($event.value)">
          @for (id of processes(); track id) { <mat-option [value]="id">{{ id }}</mat-option> }
        </mat-select>
      </mat-form-field>
      @if (recordingHere()) {
        <button mat-flat-button type="button" class="stop" [disabled]="debug.busy()" (click)="debug.stop()">Stop</button>
      } @else {
        <button mat-flat-button type="button" class="record" appTip="Records the lines which enter this component. The lines recorded before are forgotten."
          [disabled]="debug.busy() || debug.state()?.running || !known()" (click)="record()">Record</button>
      }
      <mat-button-toggle-group class="debug-view" aria-label="View" hideSingleSelectionIndicator [value]="view()"
        (change)="show($event.value)">
        <!-- A click leaves no focus behind: the arrows step through the stages, not through the views. -->
        <mat-button-toggle value="flow" (click)="release($event)">Flow</mat-button-toggle>
        <mat-button-toggle value="stepper" (click)="release($event)">Stepper</mat-button-toggle>
      </mat-button-toggle-group>
      <span class="debug-steps">
        <button mat-stroked-button type="button" class="first" appTip="To the input (Home)" (click)="first()">First</button>
        <button mat-stroked-button type="button" class="back" appTip="Left arrow" [disabled]="index() <= 0" (click)="move(-1)">Back</button>
        <button mat-stroked-button type="button" class="step" appTip="Right arrow" [disabled]="index() >= visible().length - 1"
          (click)="move(1)">Step</button>
        <button mat-stroked-button type="button" class="next-change" appTip="The next stage which changed, joined or dropped the current line"
          [disabled]="!change()" (click)="at.set(change()!)">Next change</button>
        <button mat-stroked-button type="button" class="next-breakpoint" appTip="The next newer line which meets the breakpoint, at its stage"
          [disabled]="!marked()" (click)="nextBreakpoint()">Next breakpoint</button>
      </span>
      <button mat-button type="button" class="breakpoint" [attr.aria-expanded]="panel()" (click)="openPanel()">{{ breakpointLabel() }}</button>
      <button mat-button type="button" class="clear" appTip="Forgets the recorded lines" [disabled]="debug.busy() || !lines().length"
        (click)="debug.clear()">Clear</button>
      <span class="debug-state" role="status">{{ status() }}</span>
    </div>
    @if (panel()) {
      <form class="debug-breakpoint" aria-label="Breakpoint" (submit)="$event.preventDefault(); setBreakpoint()">
        <mat-form-field subscriptSizing="dynamic" class="breakpoint-stage">
          <mat-label>Stage</mat-label>
          <mat-select [value]="form().stage" (selectionChange)="edit({ stage: $event.value })">
            @for (stage of stageChoices(); track stage.path) { <mat-option [value]="stage.path">{{ stage.title }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field subscriptSizing="dynamic" class="breakpoint-when">
          <mat-label>Condition</mat-label>
          <mat-select [value]="form().when" (selectionChange)="edit({ when: $event.value })">
            <mat-option value="reaches">a line reaches it</mat-option>
            <mat-option value="matches">the line reaching it matches</mat-option>
            @if (form().stage !== '0') { <mat-option value="dropped">the line is dropped here</mat-option> }
          </mat-select>
        </mat-form-field>
        @if (form().when === 'matches') {
          <mat-form-field subscriptSizing="dynamic" class="breakpoint-expression">
            <mat-label>Expression (RE2)</mat-label>
            <input matInput autocomplete="off" spellcheck="false" maxlength="1000" [value]="form().expression"
              (input)="edit({ expression: $any($event.target).value })">
          </mat-form-field>
        }
        <button mat-flat-button type="submit" class="set" [disabled]="debug.busy() || (form().when === 'matches' && !form().expression)">Set</button>
        @if (breakpoint(); as set) {
          <button mat-stroked-button type="button" class="arm" [disabled]="debug.busy() || !here() || armed()"
            appTip="Waits for the next line which meets it" (click)="arm()">Arm again</button>
          <button mat-button type="button" class="remove" [disabled]="debug.busy()" (click)="removeBreakpoint()">Remove</button>
        }
      </form>
    }
    @if (debug.refused()) { <p class="banner refused">{{ debug.refused() }}</p> }
    @if (debug.failure()) { <p class="banner">Cannot read the recording: {{ debug.failure() }}</p> }
    @if (elsewhere(); as other) {
      <p class="banner elsewhere">{{ debug.state()!.running ? 'A recording of' : 'The recorded lines are of' }} {{ other }}{{
        debug.state()!.running ? ' is running.' : '.' }} <a [href]="'#/debug/' + other">Show it</a></p>
    }
    @if (data.pipeline() && !known()) {
      <p class="missing">No such loki.process in the files. <a href="#/">Back to the pipeline</a></p>
    } @else {
      <div class="debug-body" [class.flow]="view() === 'flow'">
        @if (view() === 'flow') {
          <div class="debug-main">
            <!-- A canvas per component: another one opens at full size. -->
            @for (id of [componentId()]; track id) {
              <app-debug-flow [boxes]="flow().boxes" [links]="flow().links" [cards]="flow().cards" [current]="shownAt()"
                [vertical]="narrow()" (picked)="at.set($event)" (toggled)="toggle($event.path, $event.open)" />
            }
            @if (rule(); as row) {
              <div class="debug-rule">
                <h2>{{ row.heading }}</h2>
                @if (row.holder) { <a class="open-editor" [href]="row.href">Open in editor</a> }
                @if (row.raw) { <app-source [raw]="row.raw" /> }
                @if (row.error) { <p class="note">{{ row.error }}</p> }
                @if (row.id === 'source') {
                  @for (note of pathNotes(); track note) { <p class="note">{{ note }}</p> }
                }
              </div>
            }
            <section class="debug-panels" aria-label="Current stage">
              @for (side of sides(); track side.title) {
                <article class="io">
                  <h3>{{ side.title }}</h3>
                  @if (side.panel?.line; as line) {
                    <pre>{{ line.head }}@if (line.marked) {<mark>{{ line.marked }}</mark>}{{ line.tail }}</pre>
                  }
                  @for (group of side.panel?.groups; track group.name) {
                    <h4>{{ group.name }}</h4>
                    <ul>
                      @for (value of group.values; track value.name) {
                        <li [class.changed]="value.mark">
                          <code>{{ group.name === 'time' ? value.value : value.name + '="' + value.value + '"' }}</code>
                          @if (value.mark) { <small>{{ value.mark }}</small> }
                        </li>
                      }
                    </ul>
                  }
                  @if (side.note) { <p class="note">{{ side.note }}</p> }
                </article>
              } @empty {
                <p class="note">{{ lines().length ? 'Pick a line in the list to see what this stage did to it.'
                  : 'Press Record to see real lines go through the stages.' }}</p>
              }
            </section>
          </div>
        } @else {
        <nav class="debug-tree" aria-label="Stages">
          @if (tracing(); as path) {
            <ul class="debug-path" aria-label="Path of the line">
              <li>
                <span class="arrow"></span>
                <button type="button" class="pick group-other" data-path="source" [class.current]="shownAt() === 'source'"
                  [attr.aria-current]="shownAt() === 'source'" (click)="at.set('source')">
                  <span class="name">Source<small>{{ sourceName() }}</small></span>
                  <span class="mark status-{{ sourceMark().mark }}">{{ sourceMark().summary }}</span>
                </button>
              </li>
              @for (group of ruleTree(); track group.component) {
                <li class="group"><span>{{ group.component }}@if (group.holder) {<small>rules of {{ group.holder }}</small>}</span></li>
                @for (row of group.rows; track row.id) {
                  <li>
                    <span class="arrow"></span>
                    <button type="button" class="pick group-other" [attr.data-path]="row.id"
                      [class.current]="row.id === shownAt()" [attr.aria-current]="row.id === shownAt()" (click)="at.set(row.id)">
                      <span class="number">{{ row.rule }}</span>
                      <span class="name">{{ row.title }}<small>{{ row.small }}</small></span>
                      <span class="mark status-{{ row.mark }}">{{ row.summary }}</span>
                    </button>
                  </li>
                }
              }
              @for (note of pathNotes(); track note) { <li class="note">{{ note }}</li> }
            </ul>
          }
          <ul>
            @for (row of treeRows(); track row.path) {
              @if (row.block; as block) {
                <li class="group block" [style.padding-left.px]="(row.depth - 1) * 16">
                  <span>Block · {{ block.title }}@if (block.comment) {<small>{{ block.comment }}</small>}</span>
                </li>
              }
              <li [style.padding-left.px]="row.depth * 16">
                @if (row.open !== undefined) {
                  <button type="button" class="arrow" [attr.aria-expanded]="row.open" [attr.aria-label]="'Inner stages of ' + row.path"
                    (click)="toggle(row.path, row.open)">{{ row.open ? '▾' : '▸' }}</button>
                } @else { <span class="arrow"></span> }
                <button type="button" class="pick group-{{ row.group }}" [attr.data-path]="row.path"
                  [class.current]="row.path === shownAt()" [attr.aria-current]="row.path === shownAt()" (click)="at.set(row.path)">
                  <span class="number">{{ row.path === '0' ? '' : row.path }}</span>
                  <span class="name">{{ row.title }}@if (row.comment) {<small>{{ row.comment }}</small>}</span>
                  @if (row.path === breakpoint()?.stage) { <span class="bp">breakpoint</span> }
                  <span class="mark status-{{ row.mark }}">{{ row.summary }}</span>
                </button>
              </li>
            }
          </ul>
        </nav>

        <section class="debug-step" aria-label="Current stage">
          @if (rule(); as row) {
            <h2>{{ row.heading }}</h2>
            @if (row.raw) { <app-source [raw]="row.raw" /> }
            @if (row.holder) { <p><a class="open-editor" [href]="row.href">Open in editor</a></p> }
            @if (row.error) { <p class="note">{{ row.error }}</p> }
          } @else if (current(); as row) {
            <h2>{{ row.path === '0' ? 'Input' : row.path + ' · ' + row.title }}</h2>
            @if (row.stage; as stage) {
              @if (stage.comment) { <p class="comment">{{ stage.comment }}</p> }
              <app-source [raw]="stage.raw" />
              <p><a class="open-editor" [href]="editorLink(row.path)">Open in editor</a></p>
            }
          }
          @for (block of blocks(); track block.id) {
            <article class="io" [class.current]="block.current">
              <h3>{{ block.time }} <span class="mark status-{{ block.status }}">{{ block.status }}</span></h3>
              @if (block.input !== undefined) {
                <h4>{{ block.single ?? 'In' }}</h4>
                <pre class="in">{{ block.input.head }}@if (block.input.marked) {<mark>{{ block.input.marked }}</mark>}{{ block.input.tail }}</pre>
              }
              @if (block.output !== undefined) {
                <h4>Out</h4>
                <pre class="out">{{ block.output.head }}@if (block.output.marked) {<mark>{{ block.output.marked }}</mark>}{{ block.output.tail }}</pre>
              }
              @if (block.note) { <p class="note">{{ block.note }}</p> }
            </article>
          } @empty {
            <p class="note">{{ lines().length ? 'Pick a line in the list to see what this stage did to it.'
              : 'Press Record to see real lines go through the stages.' }}</p>
          }
          @if (values().length) {
            <table class="debug-values">
              <thead><tr><th>Value</th><th>Before</th><th>After</th></tr></thead>
              <tbody>
                @for (value of values(); track value.group + ' ' + value.name) {
                  <tr [class.changed]="value.changed">
                    <th scope="row"><small>{{ value.group }}</small> {{ value.name }}</th>
                    <td>{{ value.before ?? '—' }}</td>
                    <td>{{ value.after ?? '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </section>
        }

        <section class="debug-lines" aria-label="Recorded lines">
          <mat-form-field subscriptSizing="dynamic" class="debug-filter">
            <mat-label>Filter</mat-label>
            <input matInput type="search" autocomplete="off" [value]="filter()" (input)="filter.set($any($event.target).value)">
          </mat-form-field>
          <p class="where">{{ count() }}</p>
          <cdk-virtual-scroll-viewport [itemSize]="item" minBufferPx="400" maxBufferPx="800">
            <div class="line-row" *cdkVirtualFor="let line of list(); trackBy: byId" [class.current]="line.id === currentLine()"
              [class.selected]="chosen().has(line.id)">
              <mat-checkbox [checked]="chosen().has(line.id)" [disabled]="!chosen().has(line.id) && chosen().size >= max"
                [aria-label]="'Select the line of ' + line.time" (change)="check(line.id, $event.checked)" />
              <button type="button" [attr.aria-current]="line.id === currentLine()" (click)="pick(line.id)">
                <span class="meta"><span>{{ line.time }}</span>
                  @if (line.marked) { <span class="bp">breakpoint</span> }
                  @if (line.flags) { <span class="mark flags">{{ line.flags }}</span> }
                  <span class="mark ending status-{{ line.kind }}" [title]="line.ending">{{ line.ending }}</span></span>
                <span class="text">{{ line.line }}</span>
              </button>
            </div>
          </cdk-virtual-scroll-viewport>
        </section>
      </div>
    }
  `,
})
export class Debug {
  readonly componentId = input.required<string>();
  protected readonly data = inject(Data);
  protected readonly debug = inject(DebugData);
  protected readonly item = ITEM;
  protected readonly max = MAX_SELECTED;
  private readonly viewport = viewChild(CdkVirtualScrollViewport);

  private readonly inFiles = computed(() =>
    components(this.data.pipeline() ?? { files: [] }).filter((c) => c.name === 'loki.process'));
  protected readonly processes = computed(() => this.inFiles().map((c) => c.id));
  protected readonly known = computed(() => this.processes().includes(this.componentId()));
  /** The recording is of this component. */
  protected readonly here = computed(() => this.debug.state()?.component === this.componentId());
  protected readonly recordingHere = computed(() => this.here() && this.debug.state()!.running);
  protected readonly elsewhere = computed(() => {
    const state = this.debug.state();
    return state && !this.here() && (state.running || this.debug.entries().length) ? state.component : '';
  });
  protected readonly lines = computed(() => (this.here() ? this.debug.entries() : []));

  private readonly written = computed(() => this.inFiles().find((c) => c.id === this.componentId())?.stages ?? []);
  /** The expansion before a recording of a component with blocks. */
  private readonly preview = computed(() => {
    const view = this.debug.preview();
    return view?.component === this.componentId() && hasBlocks(this.written()) ? view : undefined;
  });
  /** The stages the lines went through; before a recording those of the files, expanded. */
  private readonly rows = computed(() =>
    stageRows(this.here() ? this.debug.stages() : this.preview()?.stages ?? this.written()));
  /** The places of blocks among those stages. */
  private readonly places = computed(() => (this.here() ? this.debug.blocks() : this.preview() ?? {}));
  private readonly all = computed(() => flatRows(this.rows()));

  protected readonly view = signal(storedView());
  /** A phone: the chain goes from top to bottom. */
  protected readonly narrow = signal(false);

  protected readonly at = linkedSignal({ source: this.componentId, computation: () => '0' });
  protected readonly filter = linkedSignal({ source: this.componentId, computation: () => '' });
  private readonly opened = linkedSignal({ source: this.componentId, computation: () => new Map<string, boolean>() });
  private readonly picked = linkedSignal({ source: this.componentId, computation: () => new Set<number>() });
  private readonly pickedLine = linkedSignal<string, number | undefined>({ source: this.componentId, computation: () => undefined });

  /** The choice before a recording of this component, kept only here: an expression may hold text of real lines. */
  private readonly draft = linkedSignal<string, Condition | undefined>({ source: this.componentId, computation: () => undefined });
  protected readonly breakpoint = computed<Condition | undefined>(() =>
    this.here() ? this.debug.state()!.breakpoint : this.draft());
  protected readonly armed = computed(() => this.here() && !!this.debug.state()!.breakpoint?.armed);
  protected readonly panel = linkedSignal({ source: this.componentId, computation: () => false });
  protected readonly form = linkedSignal({
    source: this.componentId, computation: (): Required<Condition> => ({ stage: '0', when: 'reaches', expression: '' }),
  });
  /** A line to scroll to. */
  private readonly jump = signal<number | undefined>(undefined);
  /** The line the list was brought to: at the top it stays there while newer ones arrive. */
  private held: number | undefined;
  /** The hit the page has moved to. */
  private seen = '';

  /** The selected lines which are still recorded. */
  protected readonly chosen = computed(() => {
    const picked = this.picked();
    return new Set(this.lines().filter((e) => picked.has(e.id)).map((e) => e.id));
  });
  protected readonly currentLine = computed(() => {
    const chosen = this.chosen();
    const picked = this.pickedLine();
    return picked !== undefined && chosen.has(picked) ? picked : [...chosen].at(-1);
  });

  private readonly endings = computed(() => {
    const state = this.debug.state();
    const rows = this.rows();
    return new Map<number, Ending>(state ? this.lines().map((e) => [e.id, ending(e, rows, state)]) : []);
  });
  /** What each selected line did, the newest first. */
  private readonly walks = computed(() => {
    const chosen = this.chosen();
    const messages = this.debug.messages();
    const endings = this.endings();
    const rows = this.rows();
    return this.lines().filter((e) => chosen.has(e.id) && messages.has(e.id)).reverse()
      .map((entry) => ({ entry, steps: walk(rows, messages.get(entry.id)!, endings.get(entry.id)!) }));
  });
  private readonly currentSteps = computed(() => this.walks().find((w) => w.entry.id === this.currentLine())?.steps);

  /** The path of the recording; absent without one, or when no source was found. */
  protected readonly tracing = computed(() => {
    const path = this.here() ? this.debug.path() : undefined;
    return path?.chains.length || path?.ends.length ? path : undefined;
  });
  /** Those of the chains of the selected lines, of all chains without one. */
  private readonly groups = computed(() => {
    const path = this.tracing();
    if (!path) return [];
    const rules = this.debug.rules();
    const chains = this.walks().filter((w) => w.entry.source)
      .map((w) => chainOf(path, w.entry, rules.get(w.entry.id)));
    return ruleGroups(path, chains.length ? chains : path.chains);
  });
  private readonly ruleWalks = computed(() => {
    const path = this.tracing();
    const groups = this.groups();
    const rules = this.debug.rules();
    return path ? this.walks().map(({ entry }) =>
      ({ entry, steps: walkRules(path, groups, entry, rules.get(entry.id) ?? []) })) : [];
  });
  private readonly currentRules = computed(() => this.ruleWalks().find((w) => w.entry.id === this.currentLine())?.steps);

  /** The groups the view shows: the canvas is a single chain, that of the current line. */
  private readonly shownGroups = computed((): RuleGroup[] => {
    if (this.view() === 'stepper') return this.groups();
    const path = this.tracing();
    const id = this.currentLine();
    return path
      ? lineGroups(path, this.lines().find((e) => e.id === id), id === undefined ? [] : this.debug.rules().get(id)) : [];
  });
  /** What the path could not follow. */
  protected readonly pathNotes = computed(() => {
    const path = this.tracing();
    if (!path) return [];
    const notes = (this.debug.state()!.sourceErrors ?? []).map((e) => `Cannot read ${e.component}: ${e.error}`);
    if (path.ends.length) notes.push(`The path ends at ${path.ends.join(', ')}: lines from there begin at Input.`);
    return notes;
  });

  /** What the selected lines did at a step of the path. */
  private ruleSummary(id: string): { mark: string; summary: string; ignored: boolean } {
    const steps = this.ruleWalks().map((w) => w.steps.get(id) ?? { status: 'not reached' as const });
    const ignored = steps.some((s) => 'ignored' in s && s.ignored);
    if (steps.length !== 1) return { mark: 'count', summary: counts(steps.map((s) => s.status)), ignored };
    return { mark: steps[0].status, summary: steps[0].status, ignored };
  }

  protected readonly sourceName = computed(() => {
    const names = new Set(this.walks().flatMap((w) => w.entry.source ?? []));
    return [...(names.size ? names : this.tracing()?.sources ?? [])].join(', ');
  });
  protected readonly sourceMark = computed(() => this.ruleSummary(SOURCE));
  protected readonly ruleTree = computed(() => this.shownGroups().map((group) => ({
    component: group.component,
    holder: group.holder === group.component ? '' : group.holder,
    rows: group.rows.map((row) => {
      const { action, body } = ruleText(row.raw);
      const summary = this.ruleSummary(row.id);
      return {
        ...row, ...summary, title: readableName(action),
        small: summary.ignored ? 'the syslog source ignores this' : body,
      };
    }),
  })));
  /** The current step of the path, when it is one. */
  protected readonly rule = computed(() => {
    const id = this.shownAt();
    if (id === SOURCE) {
      return { id, heading: 'Source', raw: '', holder: '', href: '', error: '' };
    }
    for (const group of this.shownGroups()) {
      const row = group.rows.find((r) => r.id === id);
      if (!row) continue;
      return {
        id,
        heading: `${row.component} · rule ${row.rule}`,
        raw: row.raw,
        holder: group.holder,
        href: `#/rules/${group.holder}/${row.rule}`,
        error: group.unknown !== undefined && row.rule >= group.unknown
          ? `Cannot be replayed from rule ${group.unknown} on: ${group.error}` : '',
      };
    }
    return undefined;
  });
  /** The source and the rules, in the order of the chain. */
  private readonly pathIds = computed(() => (this.tracing()
    ? [SOURCE, ...this.shownGroups().flatMap((g) => g.rows.map((r) => r.id))] : []));

  protected readonly treeRows = computed(() => {
    const places = new Map((this.places().blocks ?? []).map((b) => [b.at, b]));
    const walks = this.walks();
    const opened = this.opened();
    const one = walks.length === 1 ? walks[0].steps : undefined;
    const summary = (path: string): { mark: string; summary: string } => {
      if (one) {
        const status = one.get(path)?.status ?? 'not reached';
        return { mark: status, summary: status };
      }
      return { mark: 'count', summary: counts(walks.map(({ steps }) => steps.get(path)?.status ?? 'not reached')) };
    };
    // `inside`: the levels of blocks around the list.
    const rows = (list: readonly Row[], inside: number): {
      path: string; depth: number; title: string; comment: string; group: string; open?: boolean; mark: string; summary: string;
      block?: DebugBlock;
    }[] => {
      let left = 0;
      return list.flatMap((row) => {
      const block = places.get(row.path);
      if (block) left = block.stages;
      const member = inside + (left-- > 0 ? 1 : 0);
      const open = row.children.length
        ? opened.get(row.path) ?? walks.some((w) => w.steps.get(row.path)?.status === 'entered') : undefined;
      const shown = {
        path: row.path, depth: row.depth + member, open, block,
        title: createStage(row.stage).title,
        comment: row.stage.comment.replace(/\s+/g, ' ').trim(),
        group: STAGES[row.stage.type]?.group?.toLowerCase() ?? 'other',
        ...summary(row.path),
      };
      return open ? [shown, ...rows(row.children, member)] : [shown];
      });
    };
    return [{ path: '0', depth: 0, title: 'Input', comment: '', group: 'other', ...summary('0') }, ...rows(this.rows(), 0)];
  });
  protected readonly visible = computed(() => [...this.pathIds(), ...this.treeRows().map((r) => r.path)]);
  /** The current stage; the match around it while it is closed. */
  protected readonly shownAt = computed(() => {
    const visible = new Set(this.visible());
    if (visible.has(this.at())) return this.at();
    const parts = this.at().split('.');
    while (parts.length && !visible.has(parts.join('.'))) parts.pop();
    return parts.join('.') || '0';
  });
  protected readonly index = computed(() => this.visible().indexOf(this.shownAt()));
  protected readonly change = computed(() => {
    const steps = this.currentSteps();
    const rules = this.currentRules();
    return this.visible().slice(this.index() + 1)
      .find((path) => ['changed', 'dropped', 'joined'].includes(steps?.get(path)?.status ?? rules?.get(path)?.status ?? ''));
  });
  protected readonly current = computed(() => {
    const path = this.shownAt();
    const stage = this.all().find((r) => r.path === path)?.stage;
    return { path, stage, title: stage ? createStage(stage).title : 'Input' };
  });

  /** IN and OUT of a step of the path: the labels, at the source the line. */
  private ruleBlock(entry: Entry, path: string, walked: RuleWalk) {
    const { status, before, after } = walked;
    const source = path === SOURCE;
    const diff = before && after ? difference(labelText(before), labelText(after)) : undefined;
    const notes: string[] = [];
    if (walked.ignored) {
      notes.push('The syslog source ignores this: the line goes on with the labels as they are here.');
    } else if (status === 'dropped') notes.push('The line was dropped here.');
    else if (status === 'skipped') notes.push('The source applied no rules.');
    else if (status === 'unknown') notes.push('This rule cannot be replayed.');
    else if (status === 'not reached') {
      notes.push(entry.source ? 'The line did not come here.' : 'No message of a source was seen for this line.');
    }
    if (entry.differs) notes.push('The replay of the rules differs from what Alloy did with this line.');
    return {
      status: status as string,
      single: source ? 'Line' : undefined,
      input: source && after ? { head: entry.line, marked: '', tail: '' }
        : diff && { head: diff.head, marked: diff.before, tail: diff.tail },
      output: diff && { head: diff.head, marked: diff.after, tail: diff.tail },
      note: notes.join(' '),
    };
  }

  protected readonly blocks = computed(() => {
    const path = this.shownAt();
    const lines = this.lines();
    const rule = this.rule();
    const rules = new Map(this.ruleWalks().map((w) => [w.entry.id, w.steps]));
    return this.walks().map(({ entry, steps }) => {
      const head = { id: entry.id, current: entry.id === this.currentLine(), time: clock(entry.time) };
      if (rule) return { ...head, ...this.ruleBlock(entry, path, rules.get(entry.id)?.get(path) ?? { status: 'not reached' }) };
      const step: Step = steps.get(path) ?? { status: 'not reached' };
      const { before, after } = step;
      const diff = before && after ? difference(before.line, after.line) : undefined;
      const plain = (line: string) => ({ head: line, marked: '', tail: '' });
      let note = '';
      if (step.status === 'dropped') note = 'The line was dropped here.';
      else if (step.status === 'not reached') {
        note = entry.dropped && !entry.arrived
          ? `Dropped before the input, by ${entry.dropped.component}.` : 'The line did not come here.';
      }
      else if (step.status === 'skipped') note = 'The selector did not match: the line went past.';
      else if (step.status === 'entered' && !after) {
        const end = this.endings().get(entry.id)!;
        note = end.kind === 'dropped' ? `Dropped inside this match, at ${end.stage}.` : 'The line has not left this match.';
      } else if (step.status === 'joined') {
        const into = lines.find((e) => e.id === entry.into);
        note = into ? `Joined into the line of ${clock(into.time)}.` : 'Joined into a line which is not recorded.';
      }
      return {
        ...head,
        status: step.status as string,
        single: path === '0' ? 'Line' : undefined,
        input: path === '0' ? after && plain(after.line)
          : diff ? { head: diff.head, marked: diff.before, tail: diff.tail } : before && plain(before.line),
        output: path === '0' || step.status === 'joined' || !diff
          ? undefined : { head: diff.head, marked: diff.after, tail: diff.tail },
        note,
      };
    });
  });
  protected readonly values = computed(() => {
    const walked = this.currentRules()?.get(this.shownAt());
    if (walked) return labelRows(walked);
    const step = this.currentSteps()?.get(this.shownAt());
    return step && step.status !== 'joined' ? table(step) : [];
  });

  protected readonly stageChoices = computed(() => [
    { path: '0', title: '0 · Input' },
    ...this.all().map((r) => ({ path: r.path, title: `${r.path} · ${createStage(r.stage).title}` })),
  ]);
  protected readonly marked = computed(() => (this.breakpoint() ? nextMarked(this.lines(), this.currentLine()) : undefined));
  protected readonly breakpointLabel = computed(() => {
    const hit = this.here() && this.debug.state()!.breakpoint?.hit;
    // Without a running recording no line can come for it.
    return hit ? 'Breakpoint · hit' : this.armed() && this.recordingHere() ? 'Breakpoint · armed' : 'Breakpoint';
  });

  /** The canvas of view A. */
  protected readonly flow = computed(() => {
    const rows = this.rows();
    const tree = new Map(this.treeRows().map((r) => [r.path, r]));
    const open = new Set([...tree.values()].filter((r) => r.open).map((r) => r.path));
    const traced = !!this.tracing();
    const groups = this.shownGroups();
    for (const group of groups) open.add(frameId(group.component));
    const walks = this.walks();
    const steps = walks.map((w) => w.steps);
    const current = this.currentSteps();
    const endings = this.endings();
    const ended = walks.map((w) => endings.get(w.entry.id)!);
    const blocks = this.places().blocks ?? [];
    for (const block of blocks) open.add(blockId(block.at));
    const nodes = blockNodes(rows, blocks);
    const { boxes, links } = flowLayout(nodes, open, this.narrow(), traced ? pathNodes(groups) : []);
    const line = this.currentLine();
    const stagePath = current && linePath(rows, current, endings.get(line!)?.kind === 'out');
    const walked = this.currentRules();
    const before = walked && rulePath(groups, walked);
    const path = stagePath && {
      reached: new Set([...stagePath.reached, ...before?.reached ?? []]),
      faded: new Set([...stagePath.faded, ...before?.faded ?? []]),
    };
    if (path) blockPath(path, nodes);
    const lines = this.ruleWalks().length;
    const ruleRows = new Map(this.ruleTree().flatMap((g) => g.rows.map((r) => [r.id, r] as const)));
    const source = this.sourceMark();
    const receivers = componentEdges(components(this.data.pipeline() ?? { files: [] }))
      .filter((e) => e.data && e.source === this.componentId()).map((e) => e.target);
    const cards = new Map<string, FlowCard>(boxes.map(({ id }) => {
      const faded = !!path?.faded.has(id);
      if (id === OUTPUT) {
        const card = { number: '', title: 'Output', comment: receivers.join(', '), group: 'other', faded, fixed: true };
        return [id, { ...card, ...outputText(ended) }];
      }
      // Without a selected line a card of the path says nothing, like that of a stage.
      const said = (mark: string, text: string) => (lines ? { mark, text } : { mark: '', text: '' });
      if (id === SOURCE) {
        const card = { number: '', title: 'Source', comment: this.sourceName(), group: 'other', faded };
        return [id, { ...card, ...said(source.mark, source.summary) }];
      }
      const rule = ruleRows.get(id);
      if (rule) {
        const card = { number: `${rule.rule}`, title: rule.title, comment: rule.small, group: 'other', faded };
        return [id, { ...card, ...said(rule.mark, rule.summary) }];
      }
      const group = groups.find((g) => frameId(g.component) === id);
      if (group) {
        const text = group.holder === group.component ? '' : `rules of ${group.holder}`;
        return [id, { number: '', title: group.component, comment: '', group: 'other', faded, fixed: true, mark: '', text }];
      }
      const place = blocks.find((b) => blockId(b.at) === id);
      if (place) {
        const card = { number: '', title: `Block · ${place.title}`, comment: place.comment ?? '', group: 'block', faded };
        return [id, { ...card, fixed: true, mark: '', text: '' }];
      }
      const row = tree.get(id)!;
      const inner = this.all().find((r) => r.path === id)?.children.length ?? 0;
      const comment = id === '0' ? 'labels after relabel'
        : [row.comment, inner && !row.open ? `${inner} inner ${inner === 1 ? 'stage' : 'stages'}` : ''].filter(Boolean).join(' · ');
      const breakpoint = id === this.breakpoint()?.stage;
      return [id, {
        number: id === '0' ? '' : id, title: row.title, comment, group: row.group, open: row.open, faded, breakpoint,
        ...cardText(id, steps),
      }];
    }));
    return { boxes, cards, links: links.map((l) => ({ ...l, reached: !!path?.reached.has(l.target) })) };
  });
  /** "Came in" and "Went out of this step" of the current line; at the input only the first. */
  protected readonly sides = computed(() => {
    const block = this.blocks().find((b) => b.current);
    if (!block) return [];
    const path = this.shownAt();
    const line = this.lines().find((e) => e.id === block.id)!.line;
    const step: Step = this.rule() ? ruleStep(this.currentRules()?.get(path) ?? { status: 'not reached' }, line)
      : this.currentSteps()!.get(path) ?? { status: 'not reached' };
    const { in: came, out } = panels(step);
    return path === '0' || path === SOURCE ? [{ title: 'Came in', panel: came, note: block.note }]
      : [{ title: 'Came in', panel: came, note: '' }, { title: 'Went out of this step', panel: out, note: block.note }];
  });

  protected readonly list = computed(() => {
    const filter = this.filter().toLowerCase();
    const endings = this.endings();
    const times = new Map(this.lines().map((e) => [e.id, e.time]));
    const words = (end: Ending) => {
      if (end.kind === 'dropped') return `dropped at ${end.stage}`;
      if (end.kind === 'ruled') {
        return `dropped by ${end.component}${end.rule ? ` rule ${end.rule}` : ': no labels left'}`;
      }
      if (end.kind === 'unarrived') return 'not arrived';
      if (end.kind !== 'joined') return end.kind;
      const time = times.get(end.into);
      return time === undefined ? 'joined' : `joined into ${clock(time)}`;
    };
    const traced = !!this.tracing();
    const flags = (e: Entry) => [
      traced && !e.source && 'source not seen', e.differs && 'differs', e.noRules && 'the source applied no rules',
    ].filter(Boolean).join(', ');
    return this.lines().filter((e) => !filter || e.line.toLowerCase().includes(filter)).reverse().map((e) => {
      const end = endings.get(e.id)!;
      return {
        id: e.id, time: clock(e.time), line: e.line, kind: end.kind, ending: words(end), marked: !!e.bp, flags: flags(e),
      };
    });
  });
  protected readonly count = computed(() => {
    const all = this.lines().length;
    const shown = this.list().length;
    const selected = this.chosen().size;
    return `${shown === all ? all : `${shown} of ${all}`} ${all === 1 ? 'line' : 'lines'}${selected ? `, ${selected} selected` : ''}`;
  });
  protected readonly status = computed(() => {
    const state = this.debug.state();
    if (!state || !this.here() || !state.recording) return 'Not recorded';
    const parts = [state.running ? 'Recording' : `Recording ${REASONS[state.reason] ?? `stopped: ${state.reason}`}`];
    parts.push(`${this.lines().length} ${this.lines().length === 1 ? 'line' : 'lines'}`);
    if (state.lost) parts.push(`${state.lost} messages lost`);
    if (state.error) parts.push(state.error);
    return parts.join(' · ');
  });

  private shownList: readonly { id: number }[] = [];

  constructor() {
    const narrow = matchMedia('(max-width: 700px)');
    const fit = () => this.narrow.set(narrow.matches);
    narrow.addEventListener('change', fit);
    inject(DestroyRef).onDestroy(() => narrow.removeEventListener('change', fit));
    fit();
    // Again when the files or the definitions change.
    const version = computed(() => {
      const pipeline = this.data.pipeline();
      return hasBlocks(this.written())
        ? JSON.stringify([this.componentId(), pipeline?.files.map((f) => f.hash), pipeline?.blocks?.map((b) => b.hash)]) : '';
    });
    effect(() => {
      if (version()) untracked(() => this.debug.expand(this.componentId()));
    });
    effect(() => {
      const ids = [...this.chosen()];
      this.debug.entries();
      // Again after an answer: the line may have grown while it was read.
      this.debug.messages();
      untracked(() => this.debug.load(ids));
    });
    // Each hit moves the page once, also one found when the page is opened.
    effect(() => {
      const hit = this.here() ? this.debug.state()!.breakpoint?.hit : undefined;
      if (!hit || !this.lines().some((e) => e.id === hit.id)) return;
      const key = `${this.debug.state()!.recording}/${hit.id}`;
      if (key === this.seen) return;
      this.seen = key;
      untracked(() => this.goTo(hit.id, hit.stage));
    });
    // Rows added on top do not move a list which is scrolled down.
    afterRenderEffect(() => {
      const list = this.list();
      const jump = this.jump();
      const before = this.shownList;
      this.shownList = list;
      const viewport = this.viewport();
      if (!viewport) return;
      const at = jump === undefined ? -1 : list.findIndex((l) => l.id === jump);
      if (at >= 0) {
        this.held = jump;
        untracked(() => this.jump.set(undefined));
        requestAnimationFrame(() => viewport.scrollToOffset(at * ITEM));
        return;
      }
      const offset = viewport.measureScrollOffset();
      if (offset <= 0 && (before[0]?.id !== this.held || untracked(this.currentLine) !== this.held)) return;
      const top = before[Math.floor(offset / ITEM)];
      const index = top ? list.findIndex((l) => l.id === top.id) : -1;
      if (index < 0 || index === Math.floor(offset / ITEM)) return;
      // After the viewport has taken the new length.
      requestAnimationFrame(() => viewport.scrollToOffset(index * ITEM + (offset % ITEM)));
    });
  }

  protected byId(_: number, line: { id: number }) {
    return line.id;
  }

  /** Makes a line the only selected and current one, at a stage, and brings both into view. */
  private goTo(id: number, stage: string) {
    this.filter.set('');
    this.picked.set(new Set([id]));
    this.pickedLine.set(id);
    const parts = stage.split('.');
    this.opened.update((map) => {
      const next = new Map(map);
      for (let n = 1; n < parts.length; n++) next.set(parts.slice(0, n).join('.'), true);
      return next;
    });
    this.at.set(stage);
    this.jump.set(id);
  }

  protected nextBreakpoint() {
    const entry = this.marked();
    if (!entry) return;
    // For a match which dropped it, the inner stage which did.
    const end = this.endings().get(entry.id)!;
    const set = this.breakpoint()!;
    this.goTo(entry.id, set.when === 'dropped' && end.kind === 'dropped' ? end.stage : set.stage);
  }

  protected openPanel() {
    if (!this.panel()) {
      const set = this.breakpoint();
      this.form.set({
        // A step of the path has no breakpoint.
        stage: set?.stage ?? (this.rule() ? '0' : this.shownAt()), when: set?.when ?? 'reaches', expression: set?.expression ?? '',
      });
    }
    this.panel.update((open) => !open);
  }

  protected edit(change: Partial<Condition>) {
    this.form.update((form) => {
      const next = { ...form, ...change };
      // A line is not dropped at the input.
      return next.stage === '0' && next.when === 'dropped' ? { ...next, when: 'reaches' as const } : next;
    });
  }

  protected record() {
    const set = this.breakpoint();
    this.debug.record(this.componentId(), set && this.condition(set));
  }

  protected setBreakpoint() {
    const condition = this.condition(this.form());
    if (condition.when === 'matches' && !condition.expression) return;
    if (this.here()) this.debug.setBreakpoint(condition);
    else this.draft.set(condition);
  }

  protected arm() {
    this.debug.setBreakpoint(this.condition(this.breakpoint()!));
  }

  protected removeBreakpoint() {
    this.draft.set(undefined);
    if (this.here()) this.debug.setBreakpoint(null);
  }

  /** Only what a request holds: the backend refuses other fields. */
  private condition({ stage, when, expression }: Condition): Condition {
    return { stage, when, expression: when === 'matches' ? expression : undefined };
  }

  /** The place for a stage of a definition, the stage itself otherwise. */
  protected editorLink(path: string) {
    return `#/process/${this.componentId()}/${this.places().edit?.[path] ?? path}`;
  }

  protected switch(id: string) {
    location.hash = `#/debug/${id}`;
  }

  protected show(view: View) {
    this.view.set(view);
    try {
      localStorage.setItem(VIEW, view);
    } catch {
      // A browser which keeps nothing: the view lasts as long as the page.
    }
  }

  protected release(event: MouseEvent) {
    // Not for a key: the keyboard keeps its place.
    if (event.detail) (document.activeElement as HTMLElement | null)?.blur();
  }

  protected first() {
    this.at.set(this.visible()[0]);
  }

  protected move(by: number) {
    const path = this.visible()[this.index() + by];
    if (path) this.at.set(path);
  }

  protected toggle(path: string, open: boolean) {
    this.opened.update((map) => new Map(map).set(path, !open));
  }

  /** A click on a line: current, and the only selected one if it was not selected. */
  protected pick(id: number) {
    if (!this.chosen().has(id)) this.picked.set(new Set([id]));
    this.pickedLine.set(id);
  }

  protected check(id: number, checked: boolean) {
    const next = new Set(this.chosen());
    const current = this.currentLine();
    if (!checked) next.delete(id);
    else if (next.size < MAX_SELECTED) next.add(id);
    this.picked.set(next);
    this.pickedLine.set(current !== undefined && next.has(current) ? current : checked ? id : undefined);
  }

  protected key(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as Element;
    if (target.closest?.('input:not([type=checkbox]), textarea, mat-select, .cdk-overlay-container')) return;
    if (event.key === 'ArrowLeft') this.move(-1);
    else if (event.key === 'ArrowRight') this.move(1);
    else if (event.key === 'Home') this.first();
    else return;
    event.preventDefault();
  }
}
