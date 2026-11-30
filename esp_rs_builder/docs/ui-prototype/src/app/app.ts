import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Dashboard } from './dashboard';
import { Editor } from './editor';

@Component({
  selector: 'app-root',
  imports: [MatIconModule, MatButtonModule, Dashboard, Editor],
  template: `
    <header class="bar">
      @if (page === 'editor') {
        <button mat-icon-button aria-label="Back"><mat-icon>arrow_back</mat-icon></button>
      }
      <div class="logo"><mat-icon>developer_board</mat-icon></div>
      <div class="titles">
        <div class="t1">ESP-RS Builder</div>
        <div class="t2">Create and make your smart devices and automations</div>
      </div>
      <span class="spacer"></span>
      <button mat-icon-button aria-label="Menu"><mat-icon>more_vert</mat-icon></button>
    </header>
    <main>
      @if (page === 'editor') {
        <app-editor />
      } @else {
        <app-dashboard />
      }
    </main>
    <footer>ESP-RS Builder 0.8.0 · prototype</footer>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100vh; }
    .bar { display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 12px; background: var(--brand); color: #fff; flex: none; }
    .bar button { color: #fff; }
    .logo { width: 40px; height: 40px; border-radius: 10px; background: #fff; color: var(--brand); display: grid; place-items: center; }
    .logo mat-icon { font-size: 28px; width: 28px; height: 28px; }
    .t1 { font-weight: 500; font-size: 16px; line-height: 20px; }
    .t2 { font-size: 12px; opacity: .9; }
    .spacer { flex: 1; }
    main { flex: 1; min-height: 0; display: flex; flex-direction: column; }
    footer { flex: none; text-align: center; font-size: 11px; color: #6c7681; padding: 4px; }
  `,
})
export class App {
  protected readonly page = new URLSearchParams(location.search).get('page') ?? 'dashboard';
}
