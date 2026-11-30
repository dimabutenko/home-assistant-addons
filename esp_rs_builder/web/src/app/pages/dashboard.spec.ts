import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, withHashLocation } from '@angular/router';
import { vi } from 'vitest';
import { API_BASE } from '../api/api';
import { DeviceSummary } from '../api/types';
import { Confirm } from '../shared/confirm-dialog';
import { Dashboard } from './dashboard';

const DEVICES: DeviceSummary[] = [
  { id: 'kitchen', name: 'Kitchen light', board: 'esp32-s3', board_label: 'ESP32-S3', last_build: null, modified: 30, error: false },
  { id: 'broken', name: 'broken', board: null, board_label: null, last_build: null, modified: 20, error: true },
  { id: 'attic', name: 'Attic', board: 'esp32-s3', board_label: 'ESP32-S3', last_build: { status: 'succeeded' }, modified: 10, error: false },
];

function setup(list: DeviceSummary[] = DEVICES) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
      return url.endsWith('api/devices') ? new Response(JSON.stringify(list)) : new Response(null, { status: 204 });
    }),
  );
  TestBed.configureTestingModule({
    providers: [provideRouter([], withHashLocation()), { provide: API_BASE, useValue: 'http://x/' }],
  });
  const fixture = TestBed.createComponent(Dashboard);
  return { fixture, calls, el: fixture.nativeElement as HTMLElement };
}

async function settle(fixture: ReturnType<typeof setup>['fixture']) {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('Dashboard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows one card per device with name, file, board and build state', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    const cards = el.querySelectorAll('[data-testid=card]');
    expect(cards).toHaveLength(3);
    const text = el.textContent ?? '';
    expect(text).toContain('Kitchen light');
    expect(text).toContain('kitchen.yaml');
    expect(text).toContain('Never built');
    expect(text).toContain('Built');
    expect(text).toContain('Unreadable YAML');
    expect(text).toContain('3 devices');
  });

  it('shows the empty state when nothing is stored', async () => {
    const { fixture, el } = setup([]);
    await settle(fixture);
    expect(el.textContent).toContain('No devices yet');
    expect(el.querySelectorAll('[data-testid=card]')).toHaveLength(0);
  });

  it('shows an error with Retry when the add-on is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    TestBed.configureTestingModule({
      providers: [provideRouter([], withHashLocation()), { provide: API_BASE, useValue: 'http://x/' }],
    });
    const fixture = TestBed.createComponent(Dashboard);
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('Cannot load devices');
    expect(fixture.nativeElement.textContent).toContain('Retry');
  });

  it('deletes after confirmation only, then reloads', async () => {
    const { fixture, calls } = setup();
    await settle(fixture);
    const ask = vi.spyOn(TestBed.inject(Confirm), 'ask');
    const dash = fixture.componentInstance;

    ask.mockResolvedValueOnce(false);
    await dash.remove(DEVICES[0]);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    ask.mockResolvedValueOnce(true);
    await dash.remove(DEVICES[0]);
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual(['http://x/api/devices/kitchen']);
    expect(calls.filter((c) => c.url.endsWith('api/devices') && c.method === 'GET').length).toBeGreaterThanOrEqual(2);
  });

  it('bulk delete removes every selected device', async () => {
    const { fixture, calls } = setup();
    await settle(fixture);
    vi.spyOn(TestBed.inject(Confirm), 'ask').mockResolvedValue(true);
    const dash = fixture.componentInstance as unknown as {
      toggleSelecting(): void;
      toggleSelected(id: string): void;
      deleteSelected(): Promise<void>;
    };
    dash.toggleSelecting();
    dash.toggleSelected('kitchen');
    dash.toggleSelected('attic');
    await dash.deleteSelected();
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.url)).toEqual([
      'http://x/api/devices/kitchen',
      'http://x/api/devices/attic',
    ]);
  });

  it('renames and clones through the dialog result', async () => {
    const { fixture, calls } = setup();
    await settle(fixture);
    const open = vi.spyOn(TestBed.inject(MatDialog), 'open');
    const closes = (value: string | undefined) =>
      ({ afterClosed: () => ({ subscribe: (f: (v: string | undefined) => void) => f(value) }) }) as never;
    open.mockReturnValueOnce(closes('kitchen-2'));
    await fixture.componentInstance.rename(DEVICES[0]);
    open.mockReturnValueOnce(closes('kitchen-copy'));
    await fixture.componentInstance.clone(DEVICES[0]);
    open.mockReturnValueOnce(closes(undefined));
    await fixture.componentInstance.clone(DEVICES[0]);

    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.url)).toEqual(['http://x/api/devices/kitchen/rename', 'http://x/api/devices/kitchen/clone']);
    expect(posts.map((c) => c.body)).toEqual(['{"to":"kitchen-2"}', '{"to":"kitchen-copy"}']);
  });
});
