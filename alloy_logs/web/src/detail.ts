// What the running Alloy says about the component of the side panel or of the page, read again while it is shown.
import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { sections } from './model/detail.ts';
import type { Answer } from './model/detail.ts';

const PERIOD = 5000;

@Component({
  selector: 'app-running',
  imports: [MatButtonModule, MatExpansionModule, NgTemplateOutlet],
  host: { '[class.bar]': 'bar()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3>In the running Alloy</h3>
    @if (answer(); as at) {
      <p class="health"><span class="status {{ at.health.state }}">{{ at.health.state }}</span>
        @if (since()) { <span class="where">since {{ since() }}</span> }</p>
      @if (at.health.message) {
        <p class="message" [class.failure]="at.health.state !== 'healthy'">{{ at.health.message }}</p>
      }
      @if (at.liveDebuggingEnabled) {
        <p><a mat-stroked-button class="live" [href]="'#/live/' + componentId()">Live debugging</a></p>
      } @else {
        <p class="where">Alloy has no live debugging for this component.</p>
      }
      @if (bar()) {
        @if (shown().length) {
          <details class="more">
            <summary>Arguments, exports and debug info</summary>
            <ng-container [ngTemplateOutlet]="panels" />
          </details>
        }
      } @else {
        <ng-container [ngTemplateOutlet]="panels" />
      }
    } @else if (failure()) {
      <p class="where">{{ failure() }}</p>
    }
    <ng-template #panels>
      @for (section of shown(); track section.title) {
        <mat-expansion-panel>
          <mat-expansion-panel-header><mat-panel-title>{{ section.title }}</mat-panel-title></mat-expansion-panel-header>
          @for (table of section.tables; track table.block) {
            @if (table.block) { <h4>{{ table.block }}</h4> }
            <dl>
              @for (row of table.rows; track row.name) {
                <dt>{{ row.name }}</dt>
                <dd><pre tabindex="0">{{ row.value }}</pre></dd>
              }
            </dl>
          }
        </mat-expansion-panel>
      }
    </ng-template>
  `,
})
export class Running {
  readonly componentId = input.required<string>();
  /** On the page of a component, above its stages or rules: the values are folded away. */
  readonly bar = input(false, { transform: booleanAttribute });
  protected readonly answer = signal<Answer | undefined>(undefined);
  protected readonly failure = signal('');
  protected readonly shown = computed(() => {
    const at = this.answer();
    return at ? sections(at) : [];
  });
  protected readonly since = computed(() => {
    const time = this.answer()?.health.updatedTime;
    return time ? new Date(time).toLocaleString() : '';
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.componentId();
      const stop = new AbortController();
      this.answer.set(undefined);
      this.failure.set('');
      const read = async () => {
        try {
          const response = await fetch(`../api/v0/web/components/${id}`, { signal: stop.signal });
          if (!response.ok) {
            throw new Error(response.status === 404 ? 'Alloy does not run this component.' : `Alloy answers HTTP ${response.status}.`);
          }
          this.answer.set(await response.json());
          this.failure.set('');
        } catch (e) {
          if (stop.signal.aborted) return;
          this.answer.set(undefined);
          this.failure.set((e as Error).message);
        }
      };
      void read();
      const timer = setInterval(() => { if (!document.hidden) void read(); }, PERIOD);
      onCleanup(() => {
        stop.abort();
        clearInterval(timer);
      });
    });
  }
}
