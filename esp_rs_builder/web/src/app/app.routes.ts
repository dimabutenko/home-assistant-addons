import { Routes } from '@angular/router';
import { Kit } from './pages/kit';
import { Placeholder } from './pages/placeholder';

// Hash routing (see app.config.ts). The editor keeps its state in the query: `?open=&section=&layout=`
// (editor-state.ts). Real screens replace the placeholders in tasks 23-25.
export const routes: Routes = [
  { path: '', pathMatch: 'full', component: Placeholder, data: { title: 'Devices', task: '23 (devices dashboard)' } },
  { path: 'device/:id', component: Placeholder, data: { title: 'Device', task: '25 (device page)' } },
  { path: 'new', component: Placeholder, data: { title: 'Create a device', task: '24 (create wizard)' } },
  { path: 'secrets', component: Placeholder, data: { title: 'Secrets', task: '25 (secrets)' } },
  { path: 'kit', component: Kit },
  { path: '**', redirectTo: '' },
];
