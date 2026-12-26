import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app.ts';

bootstrapApplication(App, { providers: [provideBrowserGlobalErrorListeners()] }).catch((e) => console.error(e));
