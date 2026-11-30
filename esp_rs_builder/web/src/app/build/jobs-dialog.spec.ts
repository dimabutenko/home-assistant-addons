import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { vi } from 'vitest';
import { API_BASE, ApiClient } from '../api/api';
import { BuildRecord, JobFrame } from '../api/types';
import { Confirm } from '../shared/confirm-dialog';
import { JobsDialog, JobsDialogData } from './jobs-dialog';

const RECORD: BuildRecord = {
  id: '7',
  device: 'kitchen',
  status: 'succeeded',
  started: 1_700_000_000_000,
  finished: 1_700_000_065_000,
  duration_s: 65,
  firmware_size: 2048,
  board: 'esp32-s3',
  version: '0.14.0',
  has_firmware: true,
};

interface Fake {
  startBuild: ReturnType<typeof vi.fn>;
  deviceBuilds: ReturnType<typeof vi.fn>;
  jobLog: ReturnType<typeof vi.fn>;
  deleteJob: ReturnType<typeof vi.fn>;
  job: ReturnType<typeof vi.fn>;
  frames: { push: (f: JobFrame) => void; close: () => void };
}

function setup(data: JobsDialogData, history: BuildRecord[] = [RECORD], ask = true, start?: unknown) {
  let onFrame: (f: JobFrame) => void = () => undefined;
  let onClose: () => void = () => undefined;
  const fake: Fake = {
    startBuild: vi.fn(async () => start ?? { ok: true, job: { id: '8', status: 'running', artifact: null } }),
    deviceBuilds: vi.fn(async () => history),
    jobLog: vi.fn(async () => 'stored line 1\nstored line 2\n'),
    deleteJob: vi.fn(async () => undefined),
    job: vi.fn(async () => ({ id: '8', status: 'running', artifact: null })),
    frames: { push: (f) => onFrame(f), close: () => onClose() },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: API_BASE, useValue: 'http://x/' },
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: Confirm, useValue: { ask: vi.fn(async () => ask) } },
      {
        provide: ApiClient,
        useValue: {
          ...fake,
          firmwareUrl: (id: string) => `http://x/api/jobs/${id}/firmware.bin`,
          watchJob: (_id: string, f: (x: JobFrame) => void, c: () => void) => {
            onFrame = f;
            onClose = c;
            return () => undefined;
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(JobsDialog);
  return { fixture, fake, el: fixture.nativeElement as HTMLElement };
}

async function settle(fixture: ReturnType<typeof setup>['fixture']) {
  await fixture.whenStable();
  fixture.detectChanges();
  await new Promise((r) => setTimeout(r, 150));
  fixture.detectChanges();
}

describe('JobsDialog', () => {
  it('only lists the history when no YAML is given', async () => {
    const { fixture, fake, el } = setup({ device: 'kitchen' });
    await settle(fixture);
    expect(fake.startBuild).not.toHaveBeenCalled();
    expect(el.querySelectorAll('[data-testid="hist-row"]').length).toBe(1);
    expect(el.textContent).toContain('1 min 5 s');
    expect(el.textContent).toContain('2.0 KiB');
  });

  it('shows the stored log of a build as text', async () => {
    const { fixture, fake, el } = setup({ device: 'kitchen' });
    await settle(fixture);
    (el.querySelector('button[aria-label="View log"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(fake.jobLog).toHaveBeenCalledWith('7');
    expect(el.querySelector('[data-testid="log"]')?.textContent).toContain('stored line 2');
  });

  it('starts a build, streams the log with colours and finishes', async () => {
    const { fixture, fake, el } = setup({ device: 'kitchen', yaml: 'name: k\n' });
    await settle(fixture);
    expect(fake.startBuild).toHaveBeenCalledWith('name: k\n', 'kitchen');
    fake.frames.push({ type: 'log', line: 'plain \u001b[32mgreen\u001b[0m' });
    fake.frames.push({ type: 'status', status: 'succeeded' });
    await settle(fixture);
    expect(el.querySelector('[data-testid="log"] .ansi-green')?.textContent).toBe('green');
    expect(el.textContent).toContain('Succeeded');
    expect(el.textContent).toContain('Download');
    expect(fake.deviceBuilds.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('shows a failed build', async () => {
    const { fixture, fake, el } = setup({ device: 'kitchen', yaml: 'x' });
    await settle(fixture);
    fake.frames.push({ type: 'status', status: 'failed' });
    await settle(fixture);
    expect(el.textContent).toContain('Failed');
    expect(el.textContent).toContain('Build again');
  });

  it('shows the diagnostics when the configuration is invalid and starts no job', async () => {
    const { fixture, el } = setup({ device: 'kitchen', yaml: 'x' }, [RECORD], true, { ok: false, reason: 'invalid', diagnostics: [{ severity: 'error', path: 'sensor[0]', message: 'bad pin' }] });
    await settle(fixture);
    expect(el.textContent).toContain('has errors');
    expect(el.textContent).toContain('sensor[0]');
    expect(el.textContent).toContain('bad pin');
    expect(el.querySelector('[data-testid="log"]')).toBeNull();
  });

  it('explains a busy builder', async () => {
    const { fixture, el } = setup({ device: 'kitchen', yaml: 'x' }, [RECORD], true, { ok: false, reason: 'busy', message: 'a build is running' });
    await settle(fixture);
    expect(el.textContent).toContain('Another build is running');
  });

  it('deletes a stored build after confirmation and reloads the history', async () => {
    const { fixture, fake, el } = setup({ device: 'kitchen' });
    await settle(fixture);
    (el.querySelector('button[aria-label="Delete build"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(fake.deleteJob).toHaveBeenCalledWith('7');
    expect(fake.deviceBuilds.mock.calls.length).toBe(2);
  });

  it('keeps the build when the delete is not confirmed', async () => {
    const { fixture, fake, el } = setup({ device: 'kitchen' }, [RECORD], false);
    await settle(fixture);
    (el.querySelector('button[aria-label="Delete build"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(fake.deleteJob).not.toHaveBeenCalled();
  });

  it('disables the download of a build without an image', async () => {
    const { fixture, el } = setup({ device: 'kitchen' }, [{ ...RECORD, has_firmware: false }]);
    await settle(fixture);
    expect((el.querySelector('button[aria-label="Download firmware"]') as HTMLButtonElement).disabled).toBe(true);
  });
});
