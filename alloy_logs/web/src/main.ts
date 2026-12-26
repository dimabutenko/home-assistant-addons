import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app.ts';

// The dark tokens of the graph library hang on a class, not on the media query.
const dark = matchMedia('(prefers-color-scheme: dark)');
const theme = () => document.documentElement.classList.toggle('dark', dark.matches);
dark.addEventListener('change', theme);
theme();

bootstrapApplication(App, {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // At the density of the page a filled field has no room for its label and hides it.
    { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } },
  ],
}).catch((e) => console.error(e));
