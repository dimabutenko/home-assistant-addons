import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialogModule } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { EditorLayout } from '../editor-state';
import { Prefs } from './prefs.service';
import { ThemePref, ThemeService } from './theme.service';

@Component({
  selector: 'app-settings-dialog',
  imports: [MatDialogModule, MatButtonModule, MatButtonToggleModule, RouterLink],
  template: `
    <h2 mat-dialog-title>Settings</h2>
    <mat-dialog-content>
      <div class="label">Theme</div>
      <mat-button-toggle-group
        hideSingleSelectionIndicator
        aria-label="Theme"
        [value]="theme.pref()"
        (change)="theme.set($event.value)"
      >
        @for (o of options; track o.value) {
          <mat-button-toggle [value]="o.value">{{ o.label }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      <p class="hint">Saved in this browser only. "System" follows the device setting.</p>
      <div class="label gap">Default layout of the device page</div>
      <mat-button-toggle-group
        hideSingleSelectionIndicator
        aria-label="Default layout"
        [value]="prefs.layout()"
        (change)="prefs.setLayout($event.value)"
      >
        @for (o of layouts; track o.value) {
          <mat-button-toggle [value]="o.value">{{ o.label }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      <p class="hint">Used when the address has no <code>layout</code>. Saved in this browser only.</p>
      <div class="label gap">Secrets</div>
      <a mat-stroked-button routerLink="/secrets" mat-dialog-close>Open the Secrets page</a>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .label { font-size: var(--ui-text-min); color: var(--ui-muted); margin-bottom: 8px; }
    .gap { margin-top: 20px; }
    .hint { font-size: var(--ui-text-caption); color: var(--ui-muted); margin: 12px 0 0; }
  `,
})
export class SettingsDialog {
  protected readonly theme = inject(ThemeService);
  protected readonly prefs = inject(Prefs);
  protected readonly layouts: { value: EditorLayout; label: string }[] = [
    { value: 'form', label: 'Form' },
    { value: 'split', label: 'Split' },
    { value: 'yaml', label: 'YAML' },
  ];
  protected readonly options: { value: ThemePref; label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
}
