// The pages of the shell, kept in the address (#/library), so that "back" of the browser and of the phone works.
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Editor } from './editor';
import { n } from './i18n';
import { Later } from './later';
import { Library } from './library';
import { Store } from './store';

/** The pages of the navigation drawer: path, name, icon. */
export const SECTIONS: [string, string, string][] = [['library', n('Library'), 'video_library'], ['garlands', n('Garlands'), 'lightbulb'],
  ['palettes', n('Palettes'), 'palette'], ['scan', n('Scan'), 'photo_camera']];

/** The editor is shown for an effect only; a reload opens the last one. */
const openEffect: CanActivateFn = async () => {
  const store = inject(Store), router = inject(Router);
  await store.start();
  if (!store.item()) store.openLast();
  return store.item() ? true : router.parseUrl('/library');
};

export const routes: Routes = [
  { path: 'library', component: Library },
  { path: 'library/edit', component: Editor, canActivate: [openEffect] },
  { path: 'garlands', component: Later },
  { path: 'palettes', component: Later },
  { path: 'scan', component: Later },
  { path: '**', redirectTo: 'library' },
];
