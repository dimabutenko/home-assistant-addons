import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app.ts';

// The dark tokens of the graph library hang on a class, not on the media query.
const dark = matchMedia('(prefers-color-scheme: dark)');
const theme = () => document.documentElement.classList.toggle('dark', dark.matches);
dark.addEventListener('change', theme);
theme();

bootstrapApplication(App, { providers: [provideBrowserGlobalErrorListeners()] }).catch((e) => console.error(e));
