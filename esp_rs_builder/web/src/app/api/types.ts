// Response types of the add-on API, written by hand from ARCHITECTURE.md ("Server", "Secrets", "Editor").
// Schemas are served as raw JSON from `schemas/`; the UI reads only the keys it needs and knows no component
// or board by name.

export interface AppInfo {
  name: string;
  version: string;
}

export interface BoardPin {
  gpio: number;
  label?: string;
  ui?: { side?: string; x?: number; y?: number };
  caps?: string[];
  flags?: string[];
}

export interface FixedPin {
  id: string;
  label: string;
  kind: string;
  note?: string;
  ui?: { side?: string; x?: number; y?: number };
}

/** A board or chip schema (`GET /api/boards`). */
export interface BoardSchema {
  id: string;
  label: string;
  description?: string;
  chip_base?: string;
  /** Catalog keys of the board picker (all optional): `featured`, `tags`, `image`, `url` ("More info" link). */
  featured?: boolean;
  tags?: string[];
  image?: string;
  url?: string;
  /** Resolved from the chip: does the chip have Wi-Fi. */
  wifi?: boolean;
  /** Things wired on the board itself (user LED, BOOT button, ...). */
  onboard?: { id: string; gpio: number; active_low?: boolean }[];
  pins?: BoardPin[];
  /** Pins that are drawn but are not GPIOs (power, ground, reset). Never valid as a pin value. */
  fixed?: FixedPin[];
  [key: string]: unknown;
}

/** A component schema (`GET /api/components`); the form model is driven by `config`. */
export interface ComponentSchema {
  id: string;
  label?: string;
  status?: 'ready' | 'stub';
  config?: { properties?: Record<string, unknown>; required?: string[] };
  [key: string]: unknown;
}

export type Severity = 'error' | 'warning';

export interface Diagnostic {
  severity: Severity;
  /** YAML path such as `sensor[0].i2c_id`; empty = whole document. */
  path: string;
  message: string;
}

/** `POST /api/parse`: `200 {config}` or `422 {error}`. */
export type ParseResult =
  | { ok: true; config: Record<string, unknown> }
  | { ok: false; error: { message: string; line: number; column: number } };

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface JobInfo {
  id: string;
  status: JobStatus;
  /** `firmware.bin` once a build succeeded. */
  artifact: string | null;
}

/** One stored build of `GET /api/devices/{id}/builds` (newest first). Times are milliseconds since the Unix epoch. */
export interface BuildRecord {
  id: string;
  device: string;
  status: JobStatus;
  started: number;
  finished: number | null;
  duration_s: number | null;
  firmware_size: number | null;
  board: string;
  /** Add-on version that ran the build. */
  version: string;
  /** `interrupted` when an add-on restart ended the build. */
  note?: string;
  /** The image is still on disk (the size cap may have removed it). */
  has_firmware: boolean;
}

/** Frames of `GET /ws?job=<id>`. */
export type JobFrame = { type: 'log'; line: string } | { type: 'status'; status: JobStatus };

/** `POST /api/build` outcome: the job, or why it was not started. */
export type BuildStart =
  | { ok: true; job: JobInfo }
  | { ok: false; reason: 'invalid'; diagnostics: Diagnostic[] }
  | { ok: false; reason: 'busy' | 'error'; message: string };

/** One row of `GET /api/devices`. */
export interface DeviceSummary {
  id: string;
  name: string;
  board: string | null;
  board_label: string | null;
  /** The newest stored build of the device (any status), or `null` when it was never built. */
  last_build: { id?: string; status: JobStatus; finished?: number | null; duration_s?: number | null } | null;
  /** Milliseconds since the Unix epoch. */
  modified: number;
  /** The file does not parse (an empty file is a blank draft, not an error). */
  error: boolean;
}
