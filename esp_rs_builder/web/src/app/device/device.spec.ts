import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, withHashLocation } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { API_BASE } from '../api/api';
import { BoardSchema } from '../api/types';
import { DevicePage } from './device';

// jsdom has no layout: CodeMirror measures text with Range rects.
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
Range.prototype.getClientRects = emptyRects;
Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);

const BOARDS: BoardSchema[] = [{ id: 'esp32c6', label: 'ESP32-C6', tags: ['generic'], wifi: true, pins: [{ gpio: 15, label: 'LED' }] }];
const COMPONENTS = [
  {
    id: 'wifi', kind: 'network', title: 'Wi-Fi', yaml_key: 'wifi', singleton: true,
    config: { properties: { ssid: { type: 'string', title: 'SSID' }, password: { type: 'string', title: 'Password', 'x-secret': true } }, required: ['ssid'] },
  },
  {
    id: 'gpio_switch', kind: 'switch', title: 'GPIO switch', yaml_key: 'switch', platform: 'gpio', singleton: false,
    config: { properties: { platform: { const: 'gpio' }, id: { type: 'string', title: 'Id' }, pin: { type: 'integer', title: 'Pin' } }, required: ['pin'] },
    pins: { pin: { caps: ['output'] } },
  },
];
const YAML = 'name: bench\nboard: esp32c6\nwifi:\n  ssid: home\n  password: !secret wp\n';
const PARSED = { board: 'esp32c6', name: 'bench', wifi: { ssid: 'home', password: { $secret: 'wp' } } };

interface Opts {
  validate?: unknown[];
  modified?: number[];
}

function setup(opts: Opts = {}) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  const modified = [...(opts.modified ?? [5])];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body });
      const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
      if (url.endsWith('api/devices/bench') && method === 'GET') return new Response(YAML);
      if (url.endsWith('api/devices/bench') && method === 'PUT') return new Response(null, { status: 204 });
      if (url.endsWith('api/devices')) return json([{ id: 'bench', name: 'bench', board: 'esp32c6', board_label: 'x', last_build: null, modified: modified.length > 1 ? modified.shift() : modified[0], error: false }]);
      if (url.endsWith('api/boards')) return json(BOARDS);
      if (url.endsWith('api/components')) return json(COMPONENTS);
      if (url.endsWith('api/secrets')) return json(['wp', 'ws']);
      if (url.endsWith('api/validate')) return json(opts.validate ?? []);
      if (url.endsWith('api/parse')) {
        return String(init?.body).includes('broken')
          ? json({ error: { message: 'bad', line: 1, column: 1 } }, 422)
          : json({ config: PARSED });
      }
      return new Response(null, { status: 404 });
    }),
  );
  let result: unknown = undefined;
  const opened: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: 'device/:id', component: DevicePage }], withHashLocation()), { provide: API_BASE, useValue: 'http://x/' }],
  });
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(((_c: unknown, cfg: unknown) => {
    opened.push(cfg);
    return { afterClosed: () => of(result) };
  }) as never);
  return { calls, opened, answer: (v: unknown) => (result = v) };
}

async function open(t: ReturnType<typeof setup>) {
  const harness = await RouterTestingHarness.create();
  const page = await harness.navigateByUrl('/device/bench', DevicePage);
  const settle = async () => {
    // fetch promises are not tracked by whenStable: give them a few macrotasks
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 15));
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await settle();
  const el = harness.fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel);
  const click = async (sel: string) => {
    q(sel)?.click();
    await settle();
  };
  return { harness, page, el, q, click, settle, t };
}

describe('DevicePage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads the device, lists tiles and shows the YAML', async () => {
    const t = setup();
    const p = await open(t);
    expect(p.el.textContent).toContain('bench');
    const titles = [...p.el.querySelectorAll('app-tile .title')].map((e) => e.textContent?.trim());
    expect(titles).toEqual(['Device', 'Wi-Fi']);
    expect(p.el.querySelector('.cm-content')?.textContent).toContain('ssid: home');
    expect(t.calls.some((c) => c.url.endsWith('api/parse'))).toBe(true);
    expect(p.q<HTMLButtonElement>('.bottom button:last-child')!.disabled).toBe(true); // clean: Save disabled
  });

  it('a form edit rewrites the YAML, marks the page dirty and Save stores exactly that text', async () => {
    const t = setup();
    const p = await open(t);
    await p.click('app-tile:nth-of-type(2)');
    const ssid = p.q<HTMLInputElement>('[data-path="wifi.ssid"] input')!;
    expect(ssid.value).toBe('home');
    ssid.value = 'office';
    ssid.dispatchEvent(new Event('input'));
    await p.settle();
    expect(p.el.textContent).toContain('Unsaved changes');
    // the secret stays a reference, never a literal
    expect(p.el.querySelector('.cm-content')?.textContent).toContain('password: !secret wp');
    await p.click('.bottom button:last-child');
    const put = t.calls.find((c) => c.method === 'PUT');
    expect(String(put?.body)).toContain('ssid: office');
    expect(String(put?.body)).toContain('password: !secret wp');
    expect(p.el.textContent).not.toContain('Unsaved changes');
  });

  it('a syntax error locks the forms and keeps the last good model', async () => {
    const t = setup();
    const p = await open(t);
    await p.click('app-tile:nth-of-type(2)');
    (p.page as unknown as { onEdited(s: string): void }).onEdited('broken: [');
    await new Promise((r) => setTimeout(r, 400));
    await p.settle();
    expect(p.el.querySelector('.syntax')?.textContent).toContain('YAML error at line 1');
    expect(p.q('section.forms')?.hasAttribute('inert')).toBe(true);
    expect([...p.el.querySelectorAll('app-tile .title')].map((e) => e.textContent?.trim())).toEqual(['Device', 'Wi-Fi']);
  });

  it('shows diagnostics under the field and as a badge on the tile', async () => {
    const t = setup({ validate: [{ severity: 'error', path: 'wifi.ssid', message: 'ssid is too long' }] });
    const p = await open(t);
    expect(p.q('app-tile .badge.err')?.textContent?.trim()).toBe('1');
    await p.click('app-tile:nth-of-type(2)');
    expect(p.q('[data-path="wifi.ssid"] .err')?.textContent).toContain('ssid is too long');
  });

  it('adds a component from the catalog and selects it', async () => {
    const t = setup();
    const p = await open(t);
    t.answer('gpio_switch');
    await p.click('button.add');
    expect([...p.el.querySelectorAll('app-tile .title')].map((e) => e.textContent?.trim())).toContain('GPIO switch');
    expect(p.el.querySelector('.cm-content')?.textContent).toContain('platform: gpio');
    expect(p.q('[data-path="switch[0].pin"]')).not.toBeNull();
  });

  it('asks before leaving with unsaved changes', async () => {
    const t = setup();
    const p = await open(t);
    expect(await p.page.canLeave()).toBe(true);
    (p.page as unknown as { onEdited(s: string): void }).onEdited(`${YAML}# note\n`);
    t.answer(undefined);
    expect(await p.page.canLeave()).toBe(false);
    t.answer('discard');
    expect(await p.page.canLeave()).toBe(true);
    t.answer('save');
    expect(await p.page.canLeave()).toBe(true);
    expect(t.calls.filter((c) => c.method === 'PUT').length).toBe(1);
  });

  it('asks before overwriting a device that was saved elsewhere', async () => {
    const t = setup({ modified: [5, 9] });
    const p = await open(t);
    (p.page as unknown as { onEdited(s: string): void }).onEdited(`${YAML}# note\n`);
    t.answer(false);
    await p.click('.bottom button:last-child');
    expect(t.calls.some((c) => c.method === 'PUT')).toBe(false);
    expect(p.el.textContent).toContain('Unsaved changes');
  });
});
