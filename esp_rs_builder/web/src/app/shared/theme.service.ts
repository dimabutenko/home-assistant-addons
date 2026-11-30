import { Injectable, signal } from '@angular/core';

export type ThemePref = 'dark' | 'light' | 'system';

const KEY = 'esp-rs-builder.theme';

/** Theme preference. The only thing stored in `localStorage` is this view preference (never YAML or secrets). */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly pref = signal<ThemePref>(this.load());

  constructor() {
    this.apply(this.pref());
  }

  set(pref: ThemePref): void {
    this.pref.set(pref);
    this.apply(pref);
    try {
      localStorage.setItem(KEY, pref);
    } catch {
      /* storage may be blocked: the preference then lasts for this page only */
    }
  }

  private load(): ThemePref {
    try {
      const v = localStorage.getItem(KEY);
      if (v === 'dark' || v === 'light' || v === 'system') return v;
    } catch {
      /* storage may be blocked */
    }
    return 'system';
  }

  private apply(pref: ThemePref): void {
    const root = document.documentElement;
    if (pref === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', pref);
  }
}
