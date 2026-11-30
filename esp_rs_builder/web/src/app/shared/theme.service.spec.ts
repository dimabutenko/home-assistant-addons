import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('defaults to system (no data-theme attribute)', () => {
    const t = TestBed.inject(ThemeService);
    expect(t.pref()).toBe('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('applies and remembers an explicit choice, and clears it for system', () => {
    const t = TestBed.inject(ThemeService);
    t.set('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('esp-rs-builder.theme')).toBe('dark');
    t.set('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('reads a stored preference and ignores garbage', () => {
    localStorage.setItem('esp-rs-builder.theme', 'light');
    expect(TestBed.inject(ThemeService).pref()).toBe('light');
    TestBed.resetTestingModule();
    localStorage.setItem('esp-rs-builder.theme', 'purple');
    expect(TestBed.inject(ThemeService).pref()).toBe('system');
  });
});
