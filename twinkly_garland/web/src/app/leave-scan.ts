// Asked before the Scan page is left. Apart from that page, so that the routes do not load it.
import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { CanDeactivateFn } from '@angular/router';
import { confirm } from './confirm';
import { t } from './i18n';

/** The state of the scan (static/scanrun.js): there is none until the Scan page was opened. */
declare const SC: any;

/** A scan needs the camera picture of its page: leaving it stops the scan, after a question. */
export const leaveScan: CanDeactivateFn<unknown> = async () => {
  const dialog = inject(MatDialog);
  if (typeof SC === 'undefined' || !SC.running) return true;
  if (!await confirm(dialog, t('A scan is running. Stop it and leave the page?'), t('Stop the scan'))) return false;
  SC.cancel = true;
  SC.resume?.();
  while (SC.running) await new Promise(r => setTimeout(r, 100));
  return true;
};
