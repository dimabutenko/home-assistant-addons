import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter, withHashLocation } from '@angular/router';
import { vi } from 'vitest';
import { API_BASE } from '../api/api';
import { BoardSchema, DeviceSummary } from '../api/types';
import { Wizard } from './wizard';

const BOARDS: BoardSchema[] = [
  { id: 'esp32c6', label: 'ESP32-C6', tags: ['generic'], wifi: true },
  { id: 'esp32s3', label: 'ESP32-S3', tags: ['generic'], wifi: true },
  {
    id: 'xiao_esp32c6',
    label: 'Seeed XIAO ESP32-C6',
    chip_base: 'esp32c6',
    featured: true,
    tags: ['USB-C'],
    wifi: true,
    description: 'Seeed Studio XIAO ESP32-C6 (14-pin). Notes https://wiki.example.com/x.',
    onboard: [{ id: 'user_led', gpio: 15, active_low: true }],
  },
];
const DEVICE = (id: string): DeviceSummary => ({ id, name: id, board: 'esp32c6', board_label: 'ESP32-C6', last_build: null, modified: 1, error: false });

function setup(opts: { devices?: string[]; secrets?: string[] } = {}) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body });
      if (method === 'GET' && url.endsWith('api/boards')) return new Response(JSON.stringify(BOARDS));
      if (method === 'GET' && url.endsWith('api/devices')) return new Response(JSON.stringify((opts.devices ?? []).map(DEVICE)));
      if (method === 'GET' && url.endsWith('api/secrets')) return new Response(JSON.stringify(opts.secrets ?? []));
      return new Response(null, { status: 204 });
    }),
  );
  TestBed.configureTestingModule({ providers: [provideRouter([], withHashLocation()), { provide: API_BASE, useValue: 'http://x/' }] });
  const dialogs: unknown[] = [];
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(((_c: unknown, cfg: unknown) => {
    dialogs.push(cfg);
    return { afterClosed: () => ({ subscribe: (f: () => void) => f() }) };
  }) as never);
  const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(Wizard);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel);
  const click = async (sel: string) => {
    q(sel)?.click();
    await settle();
  };
  const type = async (sel: string, value: string) => {
    const input = q<HTMLInputElement>(sel)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  return { fixture, calls, dialogs, nav, el, settle, q, click, type };
}

async function toNameStep(t: ReturnType<typeof setup>, board = 'xiao_esp32c6') {
  await t.settle();
  await t.click('[data-testid=start-new]');
  await t.click(`[data-board=${board}]`);
}

describe('Wizard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists featured and other boards and filters by search and chip', async () => {
    const t = setup();
    await t.settle();
    await t.click('[data-testid=start-new]');
    expect(t.el.querySelectorAll('[data-testid=board-card]')).toHaveLength(3);
    expect(t.el.textContent).toContain('Featured');
    expect(t.el.textContent).toContain('Other boards');
    await t.type('[data-testid=board-search]', 'seeed');
    expect(t.el.querySelectorAll('[data-testid=board-card]')).toHaveLength(1);
    expect(t.el.textContent).not.toContain('Other boards');
    await t.type('[data-testid=board-search]', '');
    const chips = t.el.querySelectorAll<HTMLElement>('[data-testid=chip]');
    expect([...chips].map((c) => c.textContent?.trim())).toEqual(['ESP32-C6', 'ESP32-S3']);
    chips[1].click();
    await t.settle();
    expect(t.el.querySelectorAll('[data-testid=board-card]')).toHaveLength(1);
    await t.type('[data-testid=board-search]', 'nothing-like-this');
    expect(t.q('[data-testid=no-boards]')).not.toBeNull();
  });

  it('checks the name live against stored devices', async () => {
    const t = setup({ devices: ['taken'] });
    await toNameStep(t);
    expect(t.q<HTMLButtonElement>('[data-testid=name-next]')!.disabled).toBe(true);
    await t.type('[data-testid=name]', 'Taken');
    expect(t.q('[data-testid=name-hint]')!.textContent).toMatch(/already exists/);
    expect(t.q<HTMLButtonElement>('[data-testid=name-next]')!.disabled).toBe(true);
    await t.type('[data-testid=name]', 'Bench 1');
    expect(t.q<HTMLInputElement>('[data-testid=name]')!.value).toBe('bench-1');
    expect(t.q<HTMLButtonElement>('[data-testid=name-next]')!.disabled).toBe(false);
  });

  it('stores new Wi-Fi values as secrets and writes only !secret references into the YAML', async () => {
    const t = setup({ secrets: ['wifi_ssid', 'wifi_password'] });
    await toNameStep(t);
    await t.type('[data-testid=name]', 'bench');
    await t.click('[data-testid=name-next]');
    // Usual secrets exist: the wizard offers them first; switch to new values.
    await t.click('[data-testid=mode-new]');
    await t.type('[data-testid=ssid]', 'Home Net');
    await t.type('[data-testid=password]', 'dummy-value');
    await t.click('[data-testid=create]');
    const puts = t.calls.filter((c) => c.method === 'PUT');
    expect(puts.map((c) => c.url)).toEqual([
      'http://x/api/secrets/wifi_ssid_2',
      'http://x/api/secrets/wifi_password_2',
      'http://x/api/devices/bench',
    ]);
    expect(puts[0].body).toBe('Home Net');
    expect(puts[1].body).toBe('dummy-value');
    const yaml = String(puts[2].body);
    expect(yaml).toContain('ssid: !secret wifi_ssid_2');
    expect(yaml).toContain('password: !secret wifi_password_2');
    expect(yaml).not.toContain('dummy-value');
    expect(yaml).not.toContain('Home Net');
    expect(yaml).toContain('status_led:\n  pin: 15\n  inverted: true');
    expect(t.nav).toHaveBeenCalledWith(['/device', 'bench']);
  });

  it('uses existing secrets without writing any', async () => {
    const t = setup({ secrets: ['wifi_ssid', 'wifi_password'] });
    await toNameStep(t);
    await t.type('[data-testid=name]', 'bench');
    await t.click('[data-testid=name-next]');
    await t.click('[data-testid=create]');
    const puts = t.calls.filter((c) => c.method === 'PUT');
    expect(puts.map((c) => c.url)).toEqual(['http://x/api/devices/bench']);
    expect(String(puts[0].body)).toContain('ssid: !secret wifi_ssid\n');
  });

  it('Skip creates a device without Wi-Fi', async () => {
    const t = setup();
    await toNameStep(t, 'esp32s3');
    await t.type('[data-testid=name]', 'plain');
    await t.click('[data-testid=name-next]');
    await t.click('[data-testid=skip]');
    const put = t.calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toBe('http://x/api/devices/plain');
    expect(put.body).toBe('name: plain\nboard: esp32s3\n');
  });

  it('does not overwrite a device that appeared meanwhile', async () => {
    const t = setup();
    await toNameStep(t, 'esp32s3');
    await t.type('[data-testid=name]', 'plain');
    await t.click('[data-testid=name-next]');
    // Another tab creates "plain" now.
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string, init?: RequestInit) => {
      t.calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
      return url.endsWith('api/devices') ? new Response(JSON.stringify([DEVICE('plain')])) : new Response('[]');
    });
    await t.click('[data-testid=skip]');
    expect(t.calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
    expect(t.q('[data-testid=name-hint]')!.textContent).toMatch(/already exists/);
  });

  it('imports a .yaml file as it is and rejects other files', async () => {
    const t = setup();
    await t.settle();
    const input = t.q<HTMLInputElement>('[data-testid=file]')!;
    const pick = async (file: File) => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await t.settle();
    };
    await pick(new File(['x'], 'notes.txt'));
    expect(t.el.textContent).toContain('Choose a .yaml or .yml file');
    await pick(new File(['name: old\nboard: esp32c6\n'], 'Old Device.yaml'));
    expect(t.q<HTMLInputElement>('[data-testid=name]')!.value).toBe('old-device');
    await t.click('[data-testid=name-next]');
    const put = t.calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toBe('http://x/api/devices/old-device');
    expect(put.body).toBe('name: old\nboard: esp32c6\n');
  });
});
