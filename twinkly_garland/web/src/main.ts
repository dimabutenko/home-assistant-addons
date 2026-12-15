import { provideZonelessChangeDetection } from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { bootstrapApplication } from '@angular/platform-browser';
import { PreloadAllModules, provideRouter, withHashLocation, withPreloading } from '@angular/router';
import { App } from './app/app';
import { routes } from './app/routes';

bootstrapApplication(App, { providers: [
  provideZonelessChangeDetection(),
  // the pages not needed at once are fetched after the first one: no wait on a first visit, and an update of the
  // add-on does not take them away from a page that is open
  provideRouter(routes, withHashLocation(), withPreloading(PreloadAllModules)),
  { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } },
] }).catch(e => console.error(e));
