import { Injectable, signal } from '@angular/core';

/** true while the side panel holds input that is not saved. */
@Injectable({ providedIn: 'root' })
export class Unsaved {
  readonly dirty = signal(false);
}
