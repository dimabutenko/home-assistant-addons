// The look of the page: light or dark, the palette and the density.
import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { t } from './i18n';
import { DENSITIES, MODES, PALETTES, density, mode, palette, setDensity, setMode, setPalette } from './theme';

@Component({
  selector: 'app-look',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './look.html',
  styles: `:host { display: flex; flex: none; }`,
})
export class Look {
  protected readonly t = t;
  protected readonly themes = { MODES, PALETTES, DENSITIES, mode, palette, density, setMode, setPalette, setDensity };
}
