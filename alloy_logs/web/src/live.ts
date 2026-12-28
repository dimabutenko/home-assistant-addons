// The live debugging of one component: the messages of its stream as Alloy writes them, newest first. The stream runs
// only while this view is open and is not stopped; the messages stay in this component.
import { ChangeDetectionStrategy, Component, computed, effect, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { keep, refusal, split } from './model/live.ts';
import type { Message } from './model/live.ts';

const PAUSE = 2000;

@Component({
  selector: 'app-live',
  imports: [MatButtonModule, MatFormFieldModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="live-bar">
      <h2>Live debugging of {{ componentId() }}</h2>
      @if (running()) {
        <button mat-flat-button type="button" class="stop" (click)="running.set(false)">Stop</button>
      } @else {
        <button mat-flat-button type="button" class="start" (click)="start()">Start</button>
      }
      <button mat-button type="button" class="clear" [disabled]="!messages().length" (click)="messages.set([])">Clear</button>
      <mat-form-field subscriptSizing="dynamic" class="live-filter">
        <mat-label>Filter</mat-label>
        <input matInput autocomplete="off" spellcheck="false" [value]="filter()" (input)="filter.set($any($event.target).value)">
      </mat-form-field>
      <span class="live-state" role="status">{{ status() }}</span>
    </div>
    @if (failure()) { <p class="banner">{{ failure() }}</p> }
    <ol class="live-messages" aria-label="Messages, newest first">
      @for (message of shown(); track message.number) {
        <li><pre>{{ message.text }}</pre></li>
      }
    </ol>
  `,
})
export class Live {
  readonly componentId = input.required<string>();
  protected readonly running = signal(true);
  protected readonly messages = signal<Message[]>([]);
  protected readonly filter = signal('');
  protected readonly failure = signal('');
  protected readonly shown = computed(() => {
    const wanted = this.filter().toLowerCase();
    return wanted ? this.messages().filter((m) => m.text.toLowerCase().includes(wanted)) : this.messages();
  });
  protected readonly status = computed(() => {
    const all = this.messages().length;
    const count = this.filter() ? `${this.shown().length} of ${all}` : String(all);
    const state = this.running() ? (all ? 'reading' : 'waiting for messages') : 'stopped';
    return `${state}, ${count} ${all === 1 ? 'message' : 'messages'}`;
  });

  constructor() {
    // Another component starts over. The effect below is made after this one, so it sees the reset.
    effect(() => {
      this.componentId();
      untracked(() => {
        this.messages.set([]);
        this.filter.set('');
        this.start();
      });
    });
    effect((onCleanup) => {
      const id = this.componentId();
      if (!this.running()) return;
      const stop = new AbortController();
      onCleanup(() => stop.abort());
      untracked(() => this.follow(id, stop.signal)).catch((e: Error) => {
        if (stop.signal.aborted) return;
        this.failure.set(refusal(e.message));
        this.running.set(false);
      });
    });
  }

  protected start() {
    this.failure.set('');
    this.running.set(true);
  }

  private async follow(id: string, signal: AbortSignal) {
    // A stream without messages is cut by the proxy after a while: open it again.
    while (!signal.aborted) {
      const response = await fetch(`../api/v0/web/debug/${id}?heartbeat=1`, { signal });
      if (!response.ok || !response.body) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done || signal.aborted) break;
        const { messages, rest } = split(buffer + value);
        buffer = rest;
        if (messages.length) this.messages.update((kept) => keep(kept, messages));
      }
      if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, PAUSE));
    }
  }
}
