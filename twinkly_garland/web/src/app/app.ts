import { Component, DestroyRef, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatToolbarModule } from '@angular/material/toolbar';
import { confirm } from './confirm';
import { lang, setLang, t } from './i18n';
import { Preview } from './preview';
import { Store } from './store';
import { Tune } from './tune';

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatSelectModule, MatToolbarModule, Preview, Tune],
  template: `
    <mat-toolbar>
      <span>Twinkly Garland</span>
      <span class="grow"></span>
      <a matButton href="../">{{ t('Old page') }}</a>
      <mat-button-toggle-group [value]="lang()" (change)="setLang($event.value)" aria-label="Language / Язык" hideSingleSelectionIndicator>
        <mat-button-toggle value="en">EN</mat-button-toggle>
        <mat-button-toggle value="ru">RU</mat-button-toggle>
      </mat-button-toggle-group>
    </mat-toolbar>
    <main>
      @if (store.data(); as data) {
        @if (store.item()) {
          <mat-form-field class="full" subscriptSizing="dynamic">
            <mat-label>{{ t('Effect') }}</mat-label>
            <mat-select #pick [value]="store.orig()" (selectionChange)="choose(pick, $event.value)">
              @for (i of data.items; track i.name) { <mat-option [value]="i.name">{{ i.name }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <div class="editor">
            <app-preview />
            <app-tune />
          </div>
        } @else { <p>{{ t('No effects yet: make one on the old page.') }}</p> }
      } @else { <p>{{ t('Loading...') }}</p> }
    </main>`,
  styles: `
    mat-toolbar { gap: 8px; }
    main { max-width: 1200px; margin: 0 auto; padding: 16px; }
    .editor { display: grid; gap: 16px; margin-top: 16px; align-items: start; grid-template-columns: minmax(0, 1fr); }
    @media (max-width: 599px) { main { padding: 8px; } }
    @media (min-width: 900px) {
      .editor { grid-template-columns: minmax(320px, 480px) minmax(0, 1fr); }
      app-preview { position: sticky; top: 12px; max-height: calc(100vh - 24px); overflow-y: auto; }
    }`,
})
export class App {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  protected readonly t = t;
  protected readonly lang = lang;
  protected readonly setLang = setLang;

  constructor() {
    document.documentElement.lang = lang();
    void this.store.load();
    inject(DestroyRef).onDestroy(() => this.store.stopPreview());
    addEventListener('pagehide', () => this.store.stopPreview());
  }

  async choose(select: MatSelect, name: string) {
    if (this.store.dirty() && !await confirm(this.dialog, t('Drop the unsaved changes of "{name}"?', { name: this.store.orig() }), t('Discard'))) {
      select.value = this.store.orig();
      return;
    }
    this.store.edit(this.store.data()!.items.find(i => i.name === name)!);
  }
}
