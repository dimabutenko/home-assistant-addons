// The mouse wheel moves the slider that has the focus by one step (the arrow keys do it natively).
import { Directive, ElementRef, afterNextRender, inject } from '@angular/core';

export const shortValue = (v: number) => String(+v.toFixed(3));

@Directive({ selector: 'input[appFine]' })
export class Fine {
  constructor() {
    const input: HTMLInputElement = inject(ElementRef).nativeElement;
    // the input is put into its slider after this directive is made
    afterNextRender(() => input.closest('mat-slider')!.addEventListener('wheel', e => {
      const { deltaY } = e as WheelEvent;
      if (document.activeElement !== input || !deltaY) return;
      e.preventDefault();
      const old = input.value;
      if (deltaY < 0) input.stepUp(); else input.stepDown();
      if (input.value === old) return;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    }, { passive: false }));  // not passive: the page must not scroll while the value changes
  }
}
