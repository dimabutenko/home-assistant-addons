// The menu of the toolbar: the actions of the open effect (in the editor) and the look of the page.
import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { lang, setLang, t } from './i18n';
import { DENSITIES, MODES, PALETTES, density, mode, palette, setDensity, setMode, setPalette } from './theme';

@Component({
  selector: 'app-menu',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './menu.html',
})
export class Menu {
  /** The actions of the effect: none outside the editor. */
  readonly effect = input<'none' | 'new' | 'saved'>('none');
  readonly rename = output();
  readonly variations = output();
  readonly remove = output();
  protected readonly t = t;
  protected readonly lang = lang;
  protected readonly setLang = setLang;
  protected readonly themes = { MODES, PALETTES, DENSITIES, mode, palette, density, setMode, setPalette, setDensity };
}
