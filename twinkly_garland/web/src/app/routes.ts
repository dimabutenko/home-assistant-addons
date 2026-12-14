// The pages of the shell, kept in the address (#/library), so that "back" of the browser and of the phone works.
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Editor } from './editor';
import { Garlands } from './garlands';
import { n } from './i18n';
import { Library } from './library';
import { Palettes, draft } from './palettes';
import { Picker } from './picker';
import { Scan, leaveScan } from './scan';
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

export const routes: Routes = [
  { path: 'library', component: Library },
  { path: 'library/edit', component: Editor, canActivate: [openEffect] },
  { path: 'templates', component: Library, data: { templates: true } },
  { path: 'garlands', component: Garlands },
  { path: 'palettes', component: Palettes },
  // the editor of a palette on a narrow screen: there is nothing to edit after a reload of the page
  { path: 'palettes/edit', component: Palettes, canActivate: [() => draft() !== null || inject(Router).parseUrl('/palettes')] },
  { path: 'sensors', component: Picker },
  { path: 'scan', component: Scan, canDeactivate: [leaveScan] },
  { path: '**', redirectTo: 'library' },
];
