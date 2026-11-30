import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { API_BASE, ApiClient, ApiError, toWsUrl } from './api';

function setup(response: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => response(url, init));
  vi.stubGlobal('fetch', fetchMock);
  TestBed.configureTestingModule({ providers: [{ provide: API_BASE, useValue: 'https://ha.local/ingress/tok/' }] });
  return { api: TestBed.inject(ApiClient), fetchMock };
}

describe('ApiClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps every URL under the base (ingress-safe)', async () => {
    const { api, fetchMock } = setup(() => new Response('[]'));
    await api.boards();
    await api.secretNames();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'https://ha.local/ingress/tok/api/boards',
      'https://ha.local/ingress/tok/api/secrets',
    ]);
    expect(api.firmwareUrl('a b')).toBe('https://ha.local/ingress/tok/api/jobs/a%20b/firmware.bin');
  });

  it('parse returns a located error on 422', async () => {
    const body = { error: { message: 'bad', line: 3, column: 2 } };
    const { api } = setup(() => new Response(JSON.stringify(body), { status: 422 }));
    expect(await api.parse('x: [')).toEqual({ ok: false, error: body.error });
  });

  it('build distinguishes diagnostics, busy and other failures', async () => {
    const diags = [{ severity: 'error', path: 'board', message: 'missing' }];
    let { api } = setup(() => new Response(JSON.stringify(diags), { status: 422 }));
    expect(await api.startBuild('')).toEqual({ ok: false, reason: 'invalid', diagnostics: diags });
    TestBed.resetTestingModule();
    ({ api } = setup(() => new Response(JSON.stringify({ error: 'a build is already running' }), { status: 409 })));
    expect(await api.startBuild('')).toEqual({ ok: false, reason: 'busy', message: 'a build is already running' });
  });

  it('turns a network failure into ApiError(0)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    TestBed.configureTestingModule({ providers: [{ provide: API_BASE, useValue: 'http://x/' }] });
    await expect(TestBed.inject(ApiClient).info()).rejects.toBeInstanceOf(ApiError);
  });

  it('derives the WebSocket URL from the page URL scheme', () => {
    expect(toWsUrl('https://h/a/ws?job=1')).toBe('wss://h/a/ws?job=1');
    expect(toWsUrl('http://h/ws')).toBe('ws://h/ws');
  });
});
