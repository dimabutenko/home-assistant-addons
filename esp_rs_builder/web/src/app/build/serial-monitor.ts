/** Read-only serial monitor over Web Serial (task 20). Nothing is ever written to the port. */

export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

export interface SerialLike {
  requestPort(): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}

export type MonitorState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface MonitorHandlers {
  data(text: string): void;
  state(state: MonitorState, note?: string): void;
}

export interface MonitorOptions {
  baudRate?: number;
  /** Delay between reopen attempts after the port was lost. */
  retryMs?: number;
  /** Give up after this many attempts. */
  maxRetries?: number;
}

/**
 * `connect()` asks the user for a port (a user gesture is required), reads until `disconnect()`. When the port is lost
 * (the device was reset and re-enumerated, or unplugged) it keeps trying to open a granted port again.
 */
export class SerialMonitor {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly baud: number;
  private readonly retryMs: number;
  private readonly maxRetries: number;

  constructor(
    private readonly serial: SerialLike,
    private readonly on: MonitorHandlers,
    opts: MonitorOptions = {},
  ) {
    this.baud = opts.baudRate ?? 115200;
    this.retryMs = opts.retryMs ?? 1000;
    this.maxRetries = opts.maxRetries ?? 60;
  }

  async connect(): Promise<void> {
    await this.disconnect();
    const gen = ++this.generation;
    this.on.state('connecting');
    let port: SerialPortLike;
    try {
      port = await this.serial.requestPort();
    } catch (e) {
      if (gen === this.generation) this.on.state('disconnected', e instanceof Error ? e.message : String(e));
      return;
    }
    if (gen !== this.generation) return;
    this.port = port;
    if (!(await this.openAndRead(port, gen))) {
      this.on.state('disconnected', 'Cannot open the port. Is another program or tab using it?');
      this.port = null;
    }
  }

  async disconnect(): Promise<void> {
    this.generation++;
    clearTimeout(this.timer);
    const reader = this.reader;
    const port = this.port;
    this.reader = null;
    this.port = null;
    try {
      await reader?.cancel();
    } catch {
      // already closed
    }
    try {
      reader?.releaseLock();
    } catch {
      // already released
    }
    try {
      await port?.close();
    } catch {
      // the port may be gone
    }
    this.on.state('disconnected');
  }

  /** Open the port and start the read loop in the background; `false` when it could not be opened. */
  private async openAndRead(port: SerialPortLike, gen: number): Promise<boolean> {
    try {
      await port.open({ baudRate: this.baud });
    } catch {
      return false;
    }
    if (gen !== this.generation || !port.readable) {
      return false;
    }
    this.on.state('connected');
    void this.readLoop(port, gen);
    return true;
  }

  private async readLoop(port: SerialPortLike, gen: number): Promise<void> {
    const decoder = new TextDecoder();
    const reader = port.readable!.getReader();
    this.reader = reader;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (gen !== this.generation) return;
        if (done) break;
        if (value && value.length) this.on.data(decoder.decode(value, { stream: true }));
      }
    } catch {
      // the device went away: fall through to the reconnect
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // already released
      }
    }
    if (gen !== this.generation) return;
    this.reader = null;
    try {
      await port.close();
    } catch {
      // gone
    }
    this.retry(gen, 0);
  }

  private retry(gen: number, attempt: number): void {
    if (gen !== this.generation) return;
    if (attempt >= this.maxRetries) {
      this.port = null;
      this.on.state('disconnected', 'The device did not come back. Click Connect to try again.');
      return;
    }
    this.on.state('reconnecting', 'The device was reset or unplugged; waiting for it to come back.');
    this.timer = setTimeout(() => void this.tryReopen(gen, attempt), this.retryMs);
  }

  private async tryReopen(gen: number, attempt: number): Promise<void> {
    if (gen !== this.generation) return;
    const candidates: SerialPortLike[] = [];
    if (this.port) candidates.push(this.port);
    try {
      for (const p of await this.serial.getPorts()) if (!candidates.includes(p)) candidates.push(p);
    } catch {
      // ignore: the previous port is still tried
    }
    for (const p of candidates) {
      if (gen !== this.generation) return;
      this.port = p;
      if (await this.openAndRead(p, gen)) return;
    }
    this.retry(gen, attempt + 1);
  }
}
