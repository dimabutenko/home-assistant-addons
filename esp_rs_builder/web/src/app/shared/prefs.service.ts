import { Injectable, signal } from '@angular/core';
import { DEFAULT_EDITOR_STATE, EditorLayout } from '../editor-state';

const KEY = 'esp-rs-builder.layout';
const LAYOUTS: readonly EditorLayout[] = ['form', 'split', 'yaml'];

/** Default layout of the device page. A view preference only (never YAML or secrets); `?layout=` in the URL wins. */
@Injectable({ providedIn: 'root' })
export class Prefs {
  readonly layout = signal<EditorLayout>(this.load());

  setLayout(layout: EditorLayout): void {
    this.layout.set(layout);
    try {
      localStorage.setItem(KEY, layout);
    } catch {
      /* storage may be blocked: the preference then lasts for this page only */
    }
  }

  private load(): EditorLayout {
    try {
      const v = localStorage.getItem(KEY);
      const hit = LAYOUTS.find((l) => l === v);
      if (hit) return hit;
    } catch {
      /* storage may be blocked */
    }
    return DEFAULT_EDITOR_STATE.layout;
  }
}
