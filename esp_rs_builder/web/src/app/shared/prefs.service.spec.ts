import { TestBed } from '@angular/core/testing';
import { Prefs } from './prefs.service';

describe('Prefs', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to split and remembers the chosen layout', () => {
    expect(TestBed.inject(Prefs).layout()).toBe('split');
    TestBed.inject(Prefs).setLayout('yaml');
    expect(localStorage.getItem('esp-rs-builder.layout')).toBe('yaml');
    TestBed.resetTestingModule();
    expect(TestBed.inject(Prefs).layout()).toBe('yaml');
  });

  it('ignores a stored value that is not a layout', () => {
    localStorage.setItem('esp-rs-builder.layout', 'wide');
    expect(TestBed.inject(Prefs).layout()).toBe('split');
  });
});
