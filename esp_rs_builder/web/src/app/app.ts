import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ApiClient } from './api/api';
import { AboutDialog } from './shared/about-dialog';
import { SettingsDialog } from './shared/settings-dialog';
import { ThemeService } from './shared/theme.service';

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, RouterLink, RouterOutlet],
  template: `
    <header class="bar">
      @if (!onHome()) {
        <a mat-icon-button routerLink="/" aria-label="Back to devices"><mat-icon>arrow_back</mat-icon></a>
      }
      <div class="logo"><mat-icon>memory</mat-icon></div>
      <div class="titles">
        <div class="t1">ESP-RS Builder</div>
        <div class="t2">Build firmware for your smart devices</div>
      </div>
      <span class="spacer"></span>
      <button mat-icon-button [matMenuTriggerFor]="menu" aria-label="Menu"><mat-icon>more_vert</mat-icon></button>
      <mat-menu #menu="matMenu">
        <a mat-menu-item routerLink="/secrets"><mat-icon>key</mat-icon>Secrets</a>
        <button mat-menu-item (click)="openSettings()"><mat-icon>settings</mat-icon>Settings</button>
        <button mat-menu-item (click)="openAbout()"><mat-icon>info</mat-icon>About</button>
      </mat-menu>
    </header>
    <main><router-outlet /></main>
    <footer>ESP-RS Builder {{ version() }}</footer>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100vh; }
    .bar {
      display: flex; align-items: center; gap: 12px; flex: none;
      height: 56px; padding: 0 12px; background: var(--brand); color: #fff;
    }
    .bar button, .bar a { color: #fff; }
    .logo { width: 36px; height: 36px; border-radius: 10px; background: #fff; color: var(--brand); display: grid; place-items: center; }
    .logo mat-icon { width: 24px; height: 24px; font-size: 24px; }
    .t1 { font-size: var(--ui-text-title); font-weight: 500; line-height: 20px; }
    .t2 { font-size: var(--ui-text-caption); opacity: 0.9; }
    .spacer { flex: 1; }
    main { flex: 1; min-height: 0; overflow: auto; }
    footer { flex: none; text-align: center; font-size: var(--ui-text-caption); color: var(--ui-muted); padding: 4px; }
  `,
})
export class App {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly version = signal('');

  protected readonly onHome = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url.split('?')[0] === '/'),
    ),
    { initialValue: true },
  );

  constructor() {
    inject(ThemeService); // applies the stored theme before the first paint of the shell
    inject(ApiClient)
      .info()
      .then((i) => this.version.set(i.version))
      .catch(() => undefined); // the footer simply stays without a version when the add-on is unreachable
  }

  protected openSettings(): void {
    this.dialog.open(SettingsDialog, { width: '420px' });
  }

  protected openAbout(): void {
    this.dialog.open(AboutDialog, { width: '420px' });
  }
}
