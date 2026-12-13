// The colours of the effect: one palette, two blended by a sensor, or steps of it.
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { PaletteRef } from './api';
import { Help } from './help';
import { n, t } from './i18n';
import { SensorButton } from './sensor-button';
import { Store, round3 } from './store';

const MODES = [['fixed', n('fixed')], ['blend', n('blend by a sensor')], ['steps', n('steps by a sensor')]];
const ENDS = [n('Sensor low'), n('Sensor high')];
const OWN = ['#ff3000', '#0060ff'];  // where own colours start

@Component({
  selector: 'app-colours',
  imports: [Help, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, SensorButton],
  template: `
    <mat-card appearance="outlined" class="group">
      <mat-card-content>
        <div class="group-title">{{ t('Colours') }} <app-help keys="colour_mode" title="Colours" /></div>
        <mat-form-field class="full" subscriptSizing="dynamic">
          <mat-label>{{ t('Colours') }}</mat-label>
          <mat-select [value]="colors().mode" (valueChange)="store.setColorMode($event)">
            @for (m of modes; track m[0]) { <mat-option [value]="m[0]">{{ t(m[1]) }}</mat-option> }
          </mat-select>
        </mat-form-field>
        @if (colors().mode !== 'fixed') {
          <div class="part">
            <div>{{ t('Which sensor') }}</div>
            <app-sensor-button slot="colors" />
            @if (!bind()) { <div class="muted">{{ t('No sensor yet: the first colours are shown.') }}</div> }
          </div>
        }
        @for (p of colors().palettes; track $index; let i = $index) {
          <div class="part">
            @if (colors().mode === 'blend') { <div class="sub">{{ t(ends[i]) }}</div> }
            @if (colors().mode === 'steps') {
              <div class="sub">{{ t('Step {n}', { n: i + 1 }) }}</div>
              @if (i > 0) {
                <div class="row nowrap below">
                  <mat-form-field class="grow" subscriptSizing="dynamic">
                    <mat-label>{{ t('from') }}</mat-label>
                    <input matInput type="number" step="any" [value]="threshold(i)" #at (change)="setThreshold(i, at.value)">
                    <span matTextSuffix>{{ unit() }}</span>
                  </mat-form-field>
                  <app-help keys="step_from" title="Threshold of a step" />
                </div>
              }
            }
            <div class="row nowrap">
              <mat-form-field class="grow" subscriptSizing="dynamic">
                <mat-label>{{ t('Palette') }}</mat-label>
                <mat-select [value]="isOwn(p) ? 'own' : p" (valueChange)="pick(i, $event)">
                  <mat-select-trigger><span class="pal"><i [style.background]="gradient(p)"></i>{{ title(p) }}</span></mat-select-trigger>
                  @for (o of palettes(); track o.name) {
                    <mat-option [value]="o.name"><span class="pal"><i [style.background]="o.css"></i>{{ o.title }}</span></mat-option>
                  }
                  <mat-option value="own"><span class="pal"><i [style.background]="gradient(isOwn(p) ? p : own)"></i>{{ t('own colours') }}</span></mat-option>
                </mat-select>
              </mat-form-field>
              <app-help keys="palette" title="Palette" />
            </div>
            @if (isOwn(p)) {
              <div class="row">
                @for (c of asOwn(p); track $index; let k = $index) {
                  <input #cp type="color" [value]="c" (change)="setColour(i, k, cp.value)" [attr.aria-label]="t('Colour {n}', { n: k + 1 })">
                }
                @if (p.length < 6) {
                  <button matIconButton type="button" (click)="addColour(i)" [attr.aria-label]="t('Add a colour')"
                          [title]="t('Add a colour')"><mat-icon>add</mat-icon></button>
                }
                @if (p.length > 2) {
                  <button matIconButton type="button" (click)="removeColour(i)" [attr.aria-label]="t('Remove a colour')"
                          [title]="t('Remove a colour')"><mat-icon>remove</mat-icon></button>
                }
              </div>
            }
          </div>
        }
        @if (colors().mode === 'steps') {
          <div class="row part">
            @if (colors().palettes.length < 4) {
              <button matButton="outlined" type="button" (click)="addStep()"><mat-icon>add</mat-icon> {{ t('Add a step') }}</button>
            }
            @if (colors().palettes.length > 2) {
              <button matButton type="button" (click)="removeStep()"><mat-icon>remove</mat-icon> {{ t('Remove a step') }}</button>
            }
          </div>
        }
      </mat-card-content>
    </mat-card>`,
  styles: `
    :host { display: block; }
    .part { margin-top: 16px; }
    .sub { margin-bottom: 8px; font: var(--mat-sys-title-small); }
    .below { margin-bottom: 8px; }
    .pal { display: flex; align-items: center; gap: 12px; }
    .pal i { flex: none; width: 56px; height: 16px; border-radius: var(--mat-sys-corner-small); }
    input[type=color] { width: 48px; height: 32px; }`,
})
export class Colours {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly modes = MODES;
  protected readonly ends = ENDS;
  protected readonly own = OWN;
  readonly colors = computed(() => this.store.item()!.colors);
  readonly bind = computed(() => this.store.item()!.bind['colors']);
  readonly palettes = computed(() => this.store.data()!.palettes.map(p =>
    ({ name: p.name, title: p.builtin ? t(p.name) : p.name, css: this.gradient(p.name) })));
  /** The sensor whose scale the thresholds are shown in; none while it follows the last half hour. */
  private readonly scale = computed(() => { const s = this.bind()?.sensor; return s && !s.auto ? s : null; });
  readonly unit = computed(() => {
    const s = this.scale();
    if (!s) return t('% of the sensor range');
    return (!s.attribute && this.store.entities().get(s.entity)?.unit) || t('of the sensor');
  });

  protected isOwn(p: PaletteRef): p is string[] { return Array.isArray(p); }
  protected asOwn(p: PaletteRef) { return p as string[]; }
  protected gradient(p: PaletteRef) {
    if (Array.isArray(p)) return `linear-gradient(90deg, ${p.join(', ')})`;
    const stops = this.store.data()!.palettes.find(x => x.name === p)?.stops ?? [];
    return `linear-gradient(90deg, ${stops.map(s => `${s[1]} ${(s[0] * 100).toFixed(0)}%`).join(', ')})`;
  }
  protected title(p: PaletteRef) {
    if (Array.isArray(p)) return t('own colours');
    return this.store.data()!.palettes.find(x => x.name === p)?.builtin ? t(p) : p;
  }

  threshold(i: number) {
    const s = this.scale(), at = this.colors().at[i - 1];
    return s ? round3(s.min + at * (s.max - s.min)) : Math.round(at * 100);
  }

  setThreshold(i: number, text: string) {
    if (text === '' || Number.isNaN(Number(text))) return;
    const s = this.scale(), v = Number(text);
    const at = s ? (v - s.min) / (s.max - s.min) : v / 100;
    this.store.change(item => {
      item.colors.at[i - 1] = Math.min(1, Math.max(0, at));
      item.colors.at.sort((a, b) => a - b);
    });
  }

  pick(i: number, value: string) {
    this.store.change(item => {
      if (value !== 'own') item.colors.palettes[i] = value;
      else if (!Array.isArray(item.colors.palettes[i])) item.colors.palettes[i] = [...OWN];
    });
  }

  private editOwn(i: number, fn: (colours: string[]) => void) { this.store.change(item => fn(item.colors.palettes[i] as string[])); }
  setColour(i: number, k: number, v: string) { this.editOwn(i, c => { c[k] = v; }); }
  addColour(i: number) { this.editOwn(i, c => { c.push('#ffffff'); }); }
  removeColour(i: number) { this.editOwn(i, c => { c.pop(); }); }

  addStep() { this.store.setColorMode('steps', p => { p.push('lava'); }); }
  removeStep() { this.store.setColorMode('steps', p => { p.pop(); }); }
}
