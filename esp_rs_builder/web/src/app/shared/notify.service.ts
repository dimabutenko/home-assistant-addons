import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

/** One place for transient messages, so every screen reports success and errors the same way. */
@Injectable({ providedIn: 'root' })
export class Notify {
  private readonly bar = inject(MatSnackBar);

  info(message: string): void {
    this.bar.open(message, 'OK', { duration: 4000 });
  }

  /** Errors stay until dismissed. */
  error(message: string): void {
    this.bar.open(message, 'Dismiss', { duration: 0, panelClass: 'ui-snack-error' });
  }
}
