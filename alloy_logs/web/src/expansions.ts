// The expansions of the places of reusable blocks, asked from the backend once per text and state of the files.
import { inject, Injectable, signal } from '@angular/core';
import { expandBody, placeError, readExpansion } from './model/use.ts';
import type { ExpandResponse, Expansion } from './model/use.ts';
import { Data } from './data.ts';

export type Answer = Expansion | { error: string };

@Injectable({ providedIn: 'root' })
export class Expansions {
  private readonly data = inject(Data);
  private readonly answers = signal(new Map<string, Answer>());
  private readonly asked = new Set<string>();

  /** The expansion of the text of one stage.use of `file`; undefined while it is asked. */
  of(file: string, use: string): Answer | undefined {
    const pipeline = this.data.pipeline();
    const key = JSON.stringify([pipeline?.files.map((f) => f.hash), pipeline?.blocks?.map((b) => b.hash), file, use]);
    const answer = this.answers().get(key);
    if (!this.asked.has(key)) {
      this.asked.add(key);
      void this.ask(key, file, use);
    }
    return answer;
  }

  private async ask(key: string, file: string, use: string) {
    let answer: Answer;
    try {
      const response = await fetch('api/expand',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: expandBody(file, use) });
      const body = await response.json().catch(() => ({}));
      if (response.ok) answer = readExpansion(body as ExpandResponse, file);
      else answer = { error: placeError((body as { error?: string }).error ?? `HTTP ${response.status}`, file) };
    } catch (e) {
      answer = { error: (e as Error).message };
      // Asked again with the next read.
      this.asked.delete(key);
    }
    this.answers.update((map) => new Map(map).set(key, answer));
  }
}
