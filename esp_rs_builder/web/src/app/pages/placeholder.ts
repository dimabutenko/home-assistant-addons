import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';

interface PlaceholderData {
  title: string;
  task: string;
}

/** Stand-in for screens that arrive in later tasks; it only proves that the route works. */
@Component({
  selector: 'app-placeholder',
  imports: [MatIconModule],
  template: `
    <div class="box">
      <mat-icon>construction</mat-icon>
      <h2>{{ data.title }}</h2>
      <p>This screen is built in task {{ data.task }}.</p>
      @if (id) {
        <p class="mono">{{ id }}</p>
      }
    </div>
  `,
  styles: `
    .box { max-width: 480px; margin: 64px auto; padding: 0 16px; text-align: center; color: var(--ui-muted); }
    mat-icon { width: 40px; height: 40px; font-size: 40px; }
    h2 { color: var(--mat-sys-on-surface); font-size: var(--ui-text-title-lg); font-weight: 500; }
  `,
})
export class Placeholder {
  private readonly route = inject(ActivatedRoute);
  protected readonly data = this.route.snapshot.data as PlaceholderData;
  protected readonly id = this.route.snapshot.paramMap.get('id');
}
