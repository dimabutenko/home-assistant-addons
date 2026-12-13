// The sensors of the effect: what a jump of one does, sensors only for a jump, and everything that follows a sensor.
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { Bind } from './api';
import { Help } from './help';
import { low, n, t } from './i18n';
import { SensorButton } from './sensor-button';
import { Store, isJumpSlot } from './store';

const EVENTS = [['none', n('nothing happens')], ['flash', n('a flash of light')], ['ring', n('a ring at a random place')],
  ['burst', n('a burst of quick blinks')], ['comet', n('a shooting star along the wire')], ['brighten', n('the picture brightens')]];
const ON_JUMP: Record<string, string> = { ring: n('ring at a random place'), flash: n('flash'), burst: n('burst of blinks'),
  comet: n('shooting star'), brighten: n('brighten') };

@Component({
  selector: 'app-sensors',
  imports: [Help, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatListModule, MatSelectModule, SensorButton],
  template: `
    <mat-card appearance="outlined" class="group">
      <mat-card-content>
        <div class="group-title">{{ t('When a sensor jumps') }} <app-help keys="event" title="When a sensor jumps" /></div>
        <mat-form-field class="full" subscriptSizing="dynamic">
          <mat-select [value]="store.item()!.event" (valueChange)="setEvent($event)" [aria-label]="t('When a sensor jumps')">
            @for (e of events(); track e[0]) { <mat-option [value]="e[0]">{{ e[1] }}</mat-option> }
          </mat-select>
        </mat-form-field>
        @if (store.item()!.event !== 'none') { <app-sensor-button slot="event" /> }
        <div class="muted note">{{ t('A sensor of a slider can also have its own action: open it and choose "on a jump".') }}</div>
      </mat-card-content>
    </mat-card>

    <mat-card appearance="outlined" class="group">
      <mat-card-content>
        <div class="group-title">{{ t('Sensors only for a jump') }} <app-help keys="jump_only" title="Sensors only for a jump" /></div>
        <mat-action-list>
          @for (r of jumpOnly(); track r.slot) {
            <button mat-list-item lines="3" type="button" (click)="store.open.set(r.slot)">
              <mat-icon matListItemIcon>sensors</mat-icon>
              <span matListItemTitle>{{ r.sensor }}</span><span>{{ r.about }}</span>
            </button>
          }
        </mat-action-list>
        @if (freeJump(); as slot) {
          <button matButton="outlined" type="button" (click)="store.open.set(slot)"><mat-icon>add</mat-icon> {{ t('Sensor') }}</button>
        }
        <div class="muted note">{{ t('Drives nothing by itself: on a jump it makes a ring, a flash, blinks or a shooting star, brightens the picture or pushes a slider.') }}</div>
      </mat-card-content>
    </mat-card>

    <mat-card appearance="outlined" class="group">
      <mat-card-content>
        <div class="group-title">{{ t('What follows sensors') }}</div>
        <mat-action-list>
          @for (r of follows(); track r.slot) {
            <button mat-list-item lines="3" type="button" (click)="store.open.set(r.slot)">
              <mat-icon matListItemIcon>sensors</mat-icon>
              <span matListItemTitle>{{ r.sensor }}</span><span>{{ r.about }}</span>
            </button>
          }
        </mat-action-list>
        @if (!follows().length) {
          <div class="muted">{{ t('Nothing yet. Press the sensor button next to a setting, or choose the colours "by a sensor".') }}</div>
        }
      </mat-card-content>
    </mat-card>`,
  styles: `
    :host { display: block; }
    .note { margin-top: 8px; }`,
})
export class Sensors {
  protected store = inject(Store);
  protected readonly t = t;

  private readonly jumps = computed(() => [...new Set(this.store.item()!.layers.map(l => this.store.data()!.types[l.type].jump)
    .filter((j): j is string => !!j))]);
  /** What the sensor of "When a sensor jumps" can do; "throw" only with a layer that reacts to it. */
  readonly events = computed(() => {
    const list = EVENTS.map(([v, label]) => [v, t(label)]);
    if (this.jumps().length || this.store.item()!.event === 'throw') {
      list.push(['throw', this.jumps().map(j => t(j)).join(', ') || t('nothing in these layers reacts')]);
    }
    return list;
  });

  private row(slot: string) {
    const b = this.store.item()!.bind[slot];
    return { slot, sensor: this.store.entityName(b.sensor.entity),
      about: [this.store.slotLabel(slot), this.onJump(b)].filter(Boolean).join(' · ') };
  }

  private onJump(b: Bind) {
    if (!b.jump) return '';
    if (b.jump === 'push') return t('pushes {slider} on a jump', { slider: b.push ? this.store.slotLabel(b.push) : low(t('nothing yet')) });
    return t('{action} on a jump', { action: t(ON_JUMP[b.jump] ?? b.jump) });
  }

  private readonly slots = computed(() => Object.keys(this.store.item()!.bind));
  readonly jumpOnly = computed(() => this.slots().filter(isJumpSlot).sort().map(s => this.row(s)));
  readonly follows = computed(() => this.slots().filter(s => s !== 'event' && !isJumpSlot(s)).map(s => this.row(s)));
  readonly freeJump = computed(() => [1, 2, 3, 4, 5, 6, 7, 8].map(k => 'jump' + k).find(s => !this.slots().includes(s)));

  setEvent(v: string) {
    if (v === 'none' && this.store.open() === 'event') this.store.open.set(null);
    this.store.change(item => {
      item.event = v;
      if (v === 'none') delete item.bind['event'];
    });
    if (v !== 'none' && !this.store.item()!.bind['event']) this.store.open.set('event');
  }
}
