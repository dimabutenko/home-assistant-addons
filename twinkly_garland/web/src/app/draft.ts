// The palette being edited. Apart from the page of the palettes: the routes ask for it before that page is loaded.
import { signal } from '@angular/core';

export type Stop = [number, string];
export interface Draft { orig: string | null; builtin: boolean; name: string; stops: Stop[] }

// kept while the page is open: another section and back shows the palette as it was left
export const draft = signal<Draft | null>(null);
