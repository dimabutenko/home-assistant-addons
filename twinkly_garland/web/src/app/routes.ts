// The pages of the shell, kept in the address (#/library), so that "back" of the browser and of the phone works.
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { draft } from './draft';
import { n } from './i18n';
import { leaveScan } from './leave-scan';
import { Library } from './library';
import { Store } from './store';

/** The pages of the navigation drawer: path, name, icon. */
export const SECTIONS: [string, string, string][] = [['library', n('Library'), 'video_library'],
  ['templates', n('Templates'), 'dashboard'], ['garlands', n('Garlands'), 'lightbulb'],
  ['palettes', n('Palettes'), 'palette'], ['sensors', n('Sensors'), 'sensors'], ['scan', n('Scan'), 'photo_camera']];

/** The editor is shown for an effect only; a reload opens the last one. */
const openEffect: CanActivateFn = async () => {
  const store = inject(Store), router = inject(Router);
  await store.start();
  if (!store.item()) store.openLast();
  return store.item() ? true : router.parseUrl('/library');
};

// The first load brings the Library only; main.ts fetches the other pages right after it.
const editor = () => import('./editor').then(m => m.Editor);
const palettes = () => import('./palettes').then(m => m.Palettes);

export const routes: Routes = [
  { path: 'library', component: Library },
  { path: 'library/edit', loadComponent: editor, canActivate: [openEffect] },
  { path: 'templates', component: Library, data: { templates: true } },
  { path: 'garlands', loadComponent: () => import('./garlands').then(m => m.Garlands) },
  { path: 'palettes', loadComponent: palettes },
  // the editor of a palette on a narrow screen: there is nothing to edit after a reload of the page
  { path: 'palettes/edit', loadComponent: palettes, canActivate: [() => draft() !== null || inject(Router).parseUrl('/palettes')] },
  { path: 'sensors', loadComponent: () => import('./picker').then(m => m.Picker) },
  { path: 'scan', loadComponent: () => import('./scan').then(m => m.Scan), canDeactivate: [leaveScan] },
  { path: '**', redirectTo: 'library' },
];
