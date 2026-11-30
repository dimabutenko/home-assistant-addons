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

  it('device calls use the store endpoints under the base', async () => {
    const { api, fetchMock } = setup(() => new Response(null, { status: 204 }));
    await api.saveDevice('a-1', 'name: a-1\n');
    await api.renameDevice('a-1', 'b');
    await api.cloneDevice('a-1', 'c');
    await api.deleteDevice('a-1');
    expect(fetchMock.mock.calls.map((c) => [c[0], c[1]?.method, c[1]?.body])).toEqual([
      ['https://ha.local/ingress/tok/api/devices/a-1', 'PUT', 'name: a-1\n'],
      ['https://ha.local/ingress/tok/api/devices/a-1/rename', 'POST', '{"to":"b"}'],
      ['https://ha.local/ingress/tok/api/devices/a-1/clone', 'POST', '{"to":"c"}'],
      ['https://ha.local/ingress/tok/api/devices/a-1', 'DELETE', undefined],
    ]);
  });

  it('build history calls name the device and the job', async () => {
    const { api, fetchMock } = setup((url) =>
      String(url).endsWith('/log') ? new Response('one\ntwo\n') : new Response('[]', { status: 200 }),
    );
    await api.startBuild('name: a\n', 'a b');
    await api.deviceBuilds('a-1');
    expect(await api.jobLog('7')).toBe('one\ntwo\n');
    await api.deleteJob('7');
    expect(fetchMock.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['https://ha.local/ingress/tok/api/build?device=a%20b', 'POST'],
      ['https://ha.local/ingress/tok/api/devices/a-1/builds', undefined],
      ['https://ha.local/ingress/tok/api/jobs/7/log', undefined],
      ['https://ha.local/ingress/tok/api/jobs/7', 'DELETE'],
    ]);
  });

  it('a device conflict surfaces the server message', async () => {
    const { api } = setup(() => new Response(JSON.stringify({ error: 'a device with that id already exists' }), { status: 409 }));
    await expect(api.cloneDevice('a', 'b')).rejects.toMatchObject({ status: 409, message: 'a device with that id already exists' });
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
