import { Injectable, InjectionToken, inject } from '@angular/core';
import {
  AppInfo,
  BoardSchema,
  BuildRecord,
  BuildStart,
  ComponentSchema,
  DeviceSummary,
  Diagnostic,
  JobFrame,
  JobInfo,
  ParseResult,
} from './types';

/**
 * Base URL of the API root. The app is served at `<prefix>/new/` (prefix = Home Assistant ingress path or nothing)
 * with `<base href="./">`, so the API at `<prefix>/api/` is `../api/` relative to the document. Never absolute.
 */
export const API_BASE = new InjectionToken<string>('API_BASE', {
  factory: () => new URL('../', document.baseURI).href,
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** `http(s)://host/x` -> `ws(s)://host/x`. */
export function toWsUrl(httpUrl: string): string {
  return httpUrl.replace(/^http/, 'ws');
}

@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly base = inject(API_BASE);

  private url(path: string): string {
    return new URL(path, this.base).href;
  }

  private async send(path: string, init?: RequestInit): Promise<Response> {
    try {
      return await fetch(this.url(path), init);
    } catch {
      throw new ApiError(0, 'The add-on is not reachable');
    }
  }

  private async failure(res: Response): Promise<ApiError> {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body.error === 'string') message = body.error;
    } catch {
      /* not JSON: keep the status */
    }
    return new ApiError(res.status, message);
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await this.send(path);
    if (!res.ok) throw await this.failure(res);
    return (await res.json()) as T;
  }

  private postText(path: string, text: string): Promise<Response> {
    return this.send(path, {
      method: 'POST',
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: text,
    });
  }

  private async expectOk(res: Response): Promise<void> {
    if (!res.ok) throw await this.failure(res);
  }

  info(): Promise<AppInfo> {
    return this.getJson('api/info');
  }

  boards(): Promise<BoardSchema[]> {
    return this.getJson('api/boards');
  }

  components(): Promise<ComponentSchema[]> {
    return this.getJson('api/components');
  }

  devices(): Promise<DeviceSummary[]> {
    return this.getJson('api/devices');
  }

  async deviceYaml(id: string): Promise<string> {
    const res = await this.send(`api/devices/${encodeURIComponent(id)}`);
    if (!res.ok) throw await this.failure(res);
    return res.text();
  }

  /** Create or overwrite a device; the caller checks for a name clash first (the server does not). */
  async saveDevice(id: string, yaml: string): Promise<void> {
    await this.expectOk(
      await this.send(`api/devices/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        body: yaml,
      }),
    );
  }

  async deleteDevice(id: string): Promise<void> {
    await this.expectOk(await this.send(`api/devices/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  }

  renameDevice(id: string, to: string): Promise<void> {
    return this.moveDevice(id, 'rename', to);
  }

  cloneDevice(id: string, to: string): Promise<void> {
    return this.moveDevice(id, 'clone', to);
  }

  private async moveDevice(id: string, op: 'rename' | 'clone', to: string): Promise<void> {
    await this.expectOk(
      await this.send(`api/devices/${encodeURIComponent(id)}/${op}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to }),
      }),
    );
  }

  async validate(yaml: string): Promise<Diagnostic[]> {
    const res = await this.postText('api/validate', yaml);
    if (!res.ok) throw await this.failure(res);
    return (await res.json()) as Diagnostic[];
  }

  async parse(yaml: string): Promise<ParseResult> {
    const res = await this.postText('api/parse', yaml);
    if (res.ok) return { ok: true, config: ((await res.json()) as { config: Record<string, unknown> }).config };
    if (res.status === 422) {
      const body = (await res.json()) as { error: { message: string; line: number; column: number } };
      return { ok: false, error: body.error };
    }
    throw await this.failure(res);
  }

  /** Names only; values are returned by nothing except `secretsFile()`. */
  secretNames(): Promise<string[]> {
    return this.getJson('api/secrets');
  }

  async putSecret(name: string, value: string): Promise<void> {
    await this.expectOk(await this.send(`api/secrets/${encodeURIComponent(name)}`, { method: 'PUT', body: value }));
  }

  async deleteSecret(name: string): Promise<void> {
    await this.expectOk(await this.send(`api/secrets/${encodeURIComponent(name)}`, { method: 'DELETE' }));
  }

  async secretsFile(): Promise<string> {
    const res = await this.send('api/secrets/file');
    if (!res.ok) throw await this.failure(res);
    return res.text();
  }

  async putSecretsFile(text: string): Promise<void> {
    await this.expectOk(await this.send('api/secrets/file', { method: 'PUT', body: text }));
  }

  /** `device` = the saved device the build belongs to: its log and image are kept in the build history. */
  async startBuild(yaml: string, device?: string): Promise<BuildStart> {
    const res = await this.postText(device ? `api/build?device=${encodeURIComponent(device)}` : 'api/build', yaml);
    if (res.ok) return { ok: true, job: (await res.json()) as JobInfo };
    if (res.status === 422) {
      const body: unknown = await res.json();
      if (Array.isArray(body)) return { ok: false, reason: 'invalid', diagnostics: body as Diagnostic[] };
      return { ok: false, reason: 'error', message: (body as { error?: string }).error ?? 'The configuration cannot be built' };
    }
    const failure = await this.failure(res);
    return { ok: false, reason: res.status === 409 ? 'busy' : 'error', message: failure.message };
  }

  /** Stored builds of a device, newest first. */
  deviceBuilds(id: string): Promise<BuildRecord[]> {
    return this.getJson(`api/devices/${encodeURIComponent(id)}/builds`);
  }

  /** The full log of a live or stored job. */
  async jobLog(id: string): Promise<string> {
    const res = await this.send(`api/jobs/${encodeURIComponent(id)}/log`);
    if (!res.ok) throw await this.failure(res);
    return res.text();
  }

  /** Remove a stored build (log, record and image). */
  async deleteJob(id: string): Promise<void> {
    await this.expectOk(await this.send(`api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }));
  }

  job(id: string): Promise<JobInfo> {
    return this.getJson(`api/jobs/${encodeURIComponent(id)}`);
  }

  /** URL of the merged firmware image of a finished job (download / flashing). */
  firmwareUrl(id: string): string {
    return this.url(`api/jobs/${encodeURIComponent(id)}/firmware.bin`);
  }

  /** Log and status frames of a job; the server closes after the final status. Returns a function that closes it. */
  watchJob(id: string, onFrame: (f: JobFrame) => void, onClose: () => void): () => void {
    const ws = new WebSocket(toWsUrl(this.url(`ws?job=${encodeURIComponent(id)}`)));
    ws.onmessage = (ev) => {
      try {
        onFrame(JSON.parse(String(ev.data)) as JobFrame);
      } catch {
        /* ignore a malformed frame */
      }
    };
    ws.onclose = onClose;
    return () => ws.close();
  }
}
