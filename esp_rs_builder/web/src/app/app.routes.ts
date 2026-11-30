import { Routes } from '@angular/router';
import { Kit } from './pages/kit';
import { Dashboard } from './pages/dashboard';
import { Placeholder } from './pages/placeholder';

// Hash routing (see app.config.ts). The editor keeps its state in the query: `?open=&section=&layout=`
// (editor-state.ts). Real screens replace the placeholders in tasks 23-25.
export const routes: Routes = [
  { path: '', pathMatch: 'full', component: Dashboard },
  {
    path: 'device/:id',
    loadComponent: () => import('./device/device').then((m) => m.DevicePage),
    canDeactivate: [(page: { canLeave(): Promise<boolean> }) => page.canLeave()],
  },
  { path: 'new', loadComponent: () => import('./pages/wizard').then((m) => m.Wizard) },
  { path: 'secrets', component: Placeholder, data: { title: 'Secrets', task: '25 (secrets)' } },
  { path: 'kit', component: Kit },
  { path: '**', redirectTo: '' },
];
