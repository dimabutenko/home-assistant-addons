import { TestBed } from '@angular/core/testing';
import { provideRouter, withHashLocation } from '@angular/router';
import { vi } from 'vitest';
import { API_BASE } from './api/api';
import { App } from './app';
import { routes } from './app.routes';

describe('App shell', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ name: 'ESP-RS Builder', version: '1.2.3' }))),
    );
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes, withHashLocation()), { provide: API_BASE, useValue: 'http://x/' }],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('renders the brand and the version from the server', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('ESP-RS Builder');
    expect(text).toContain('1.2.3');
    expect(text.toLowerCase()).not.toContain('esphome');
  });

  it('has the four routes of the task and no others', () => {
    const paths = routes.map((r) => r.path).filter((p) => p !== '**' && p !== 'kit');
    expect(paths).toEqual(['', 'device/:id', 'new', 'secrets']);
  });
});
