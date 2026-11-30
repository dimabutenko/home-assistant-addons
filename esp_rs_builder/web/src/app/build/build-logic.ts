import { BuildRecord, JobStatus } from '../api/types';

export const STATUS_LABELS: Record<JobStatus, string> = {
  queued: 'Queued',
  running: 'Building',
  succeeded: 'Succeeded',
  failed: 'Failed',
};

export function isFinal(status: JobStatus): boolean {
  return status === 'succeeded' || status === 'failed';
}

/** `65` -> `1 min 5 s`, `4` -> `4 s`, `null` -> `-`. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '-';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${s % 60} s`;
}

/** Bytes in binary units, one decimal for KiB and above. */
export function formatSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

/** The newest stored build whose image is still on disk (records come newest first). */
export function latestFirmware(records: BuildRecord[]): BuildRecord | null {
  return records.find((r) => r.status === 'succeeded' && r.has_firmware) ?? null;
}

/** Why a finished record has no image to download, or `''`. */
export function noImageReason(r: BuildRecord): string {
  if (r.status !== 'succeeded') return 'This build did not succeed';
  if (!r.has_firmware) return 'The image was removed to free space';
  return '';
}

/** `http(s)` Web Serial exists only in Chromium-based browsers, in a secure context. */
export function serialSupported(nav: object | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  return !!nav && 'serial' in nav;
}
