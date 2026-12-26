import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import logo from '../../ui/src/assets/alloy-logo.svg';
import type { PipelineData } from '../../ui/src/model/api.ts';
import { BUTTONS } from '../../ui/src/model/controls.ts';
import { components } from '../../ui/src/model/graph.ts';

/** The skeleton: the top bar and the names of the components. URLs are relative to /pipeline/. */
@Component({
  selector: 'app-root',
  imports: [MatListModule, MatProgressBarModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="navbar">
      <a class="logo" href="../"><img [src]="logo" alt="Grafana Alloy Logo" title="Grafana Alloy"></a>
      <nav>
        <a href="../">Alloy UI</a>
        <a href="#/">Pipeline</a>
      </nav>
      <a href="api/download" download [matTooltip]="download.hint('')">{{ download.label }}</a>
    </header>
    @if (error()) {
      <p class="banner">Cannot load the pipeline: {{ error() }}</p>
    } @else if (!names()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading the pipeline" />
    }
    <main>
      <mat-list>
        @for (name of names(); track $index) {
          <mat-list-item>{{ name }}</mat-list-item>
        }
      </mat-list>
    </main>
  `,
})
export class App {
  protected readonly logo = logo;
  protected readonly download = BUTTONS.download;
  protected readonly names = signal<string[] | undefined>(undefined);
  protected readonly error = signal('');

  constructor() {
    fetch('api/pipeline')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: PipelineData) => this.names.set(components(data).map((c) => c.id)))
      .catch((e: Error) => this.error.set(e.message));
  }
}
