import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, withHashLocation } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { API_BASE } from '../api/api';
import { SecretsPage } from './secrets';

const FILE = '# wifi\nwifi_password: dummy-one\nssid: "dummy-two"\n';

function setup(opts: { unreadable?: boolean } = {}) {
  let file = FILE;
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: init?.body });
      if (url.endsWith('api/secrets/file')) {
        if (method === 'PUT') {
          if (String(init?.body).includes('bad')) return new Response(JSON.stringify({ error: 'not a flat map' }), { status: 422 });
          file = String(init?.body);
          return new Response(null, { status: 204 });
        }
        return opts.unreadable ? new Response('nope', { status: 500 }) : new Response(file);
      }
      if (url.endsWith('api/secrets')) return new Response(JSON.stringify([...file.matchAll(/^([A-Za-z0-9_]+):/gm)].map((m) => m[1])));
      if (url.includes('api/secrets/') && method === 'PUT') {
        file += `${decodeURIComponent(url.split('api/secrets/')[1])}: ${init?.body}\n`;
        return new Response(null, { status: 204 });
      }
      if (url.includes('api/secrets/') && method === 'DELETE') {
        const n = decodeURIComponent(url.split('api/secrets/')[1]);
        file = file.split('\n').filter((l) => !l.startsWith(`${n}:`)).join('\n');
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    }),
  );
  let answer: unknown = true;
  const asked: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: 'secrets', component: SecretsPage }], withHashLocation()), { provide: API_BASE, useValue: 'http://x/' }],
  });
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(((_c: unknown, cfg: unknown) => {
    asked.push(cfg);
    return { afterClosed: () => of(answer) };
  }) as never);
  return { calls, asked, answer: (v: unknown) => (answer = v) };
}

async function open() {
  const harness = await RouterTestingHarness.create();
  const page = await harness.navigateByUrl('/secrets', SecretsPage);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 10));
      await harness.fixture.whenStable();
      harness.detectChanges();
    }
  };
  await settle();
  const el = harness.fixture.nativeElement as HTMLElement;
  const type = async (sel: string, v: string) => {
    const i = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(sel)!;
    i.value = v;
    i.dispatchEvent(new Event('input'));
    await settle();
  };
  const click = async (pred: (b: HTMLButtonElement) => boolean) => {
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(pred)?.click();
    await settle();
  };
  const byText = (t: string) => (b: HTMLButtonElement) => b.textContent?.trim() === t;
  const names = () => [...el.querySelectorAll('.names .n')].map((e) => e.textContent);
  return { page, el, settle, type, click, byText, names };
}

describe('SecretsPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists names and shows the file masked', async () => {
    setup();
    const p = await open();
    expect(p.names()).toEqual(['wifi_password', 'ssid']);
    const text = p.el.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(text.value).toContain('wifi_password: ••••••');
    expect(text.value).toContain('# wifi');
    expect(text.value).not.toContain('dummy-one');
    expect(text.readOnly).toBe(true);
  });

  it('Show values makes the file editable, Save stores the text, server errors are shown', async () => {
    const t = setup();
    const p = await open();
    await p.click(p.byText('Show values'));
    const ta = p.el.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(ta.readOnly).toBe(false);
    expect(ta.value).toContain('dummy-one');
    await p.type('textarea', 'bad: x');
    await p.click(p.byText('Save'));
    expect(p.el.textContent).toContain('Not saved');
    expect(p.el.textContent).toContain('not a flat map');
    await p.type('textarea', 'a_b: new-value\n');
    await p.click(p.byText('Save'));
    expect(t.calls.find((c) => c.method === 'PUT' && c.url.endsWith('api/secrets/file') && String(c.body).startsWith('a_b'))).toBeTruthy();
    expect(p.names()).toEqual(['a_b']);
    expect(p.el.textContent).toContain('Saved.');
  });

  it('adds a secret; a taken name asks before replacing; a bad name is refused', async () => {
    const t = setup();
    const p = await open();
    await p.type('input[maxlength="64"]', 'bad name');
    expect(p.el.textContent).toContain('letters, digits and underscores');
    await p.type('input[maxlength="64"]', 'mqtt_pass');
    await p.type('input[type=password]', 'dummy-three');
    await p.click(p.byText('Add secret'));
    expect(t.calls.some((c) => c.method === 'PUT' && c.url.endsWith('api/secrets/mqtt_pass') && c.body === 'dummy-three')).toBe(true);
    expect(p.names()).toContain('mqtt_pass');
    t.answer(false);
    await p.type('input[maxlength="64"]', 'ssid');
    await p.type('input[type=password]', 'dummy-four');
    await p.click(p.byText('Add secret'));
    expect(t.asked.length).toBe(1);
    expect(t.calls.filter((c) => c.method === 'PUT' && c.url.endsWith('api/secrets/ssid')).length).toBe(0);
  });

  it('deletes after confirmation only', async () => {
    const t = setup();
    const p = await open();
    const del = (b: HTMLButtonElement) => b.getAttribute('aria-label') === 'Delete secret ssid';
    t.answer(false);
    await p.click(del);
    expect(t.calls.some((c) => c.method === 'DELETE')).toBe(false);
    t.answer(true);
    await p.click(del);
    expect(t.calls.some((c) => c.method === 'DELETE' && c.url.endsWith('api/secrets/ssid'))).toBe(true);
    expect(p.names()).toEqual(['wifi_password']);
  });

  it('unsaved edits block delete and the leave guard asks', async () => {
    const t = setup();
    const p = await open();
    await p.click(p.byText('Show values'));
    await p.type('textarea', 'x: y\n');
    await p.click((b) => b.getAttribute('aria-label') === 'Delete secret ssid');
    expect(t.calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(p.el.textContent).toContain('Save or revert');
    t.answer(false);
    expect(await p.page.canLeave()).toBe(false);
    await p.click(p.byText('Revert'));
    expect(await p.page.canLeave()).toBe(true);
  });

  it('a file that cannot be read is never editable', async () => {
    setup({ unreadable: true });
    const p = await open();
    expect(p.el.textContent).toContain('Cannot read the secrets file');
    const show = [...p.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Show values'))!;
    expect(show.disabled).toBe(true);
    expect(p.el.querySelector<HTMLTextAreaElement>('textarea')!.readOnly).toBe(true);
  });
});
