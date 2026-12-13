// A page that is not moved from the old front end yet.
import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { t } from './i18n';

@Component({
  selector: 'app-later',
  imports: [MatButtonModule],
  template: `<p>{{ t('This tab is not moved to the new page yet.') }}</p><a matButton="filled" href="../">{{ t('Old page') }}</a>`,
})
export class Later {
  protected readonly t = t;
}
