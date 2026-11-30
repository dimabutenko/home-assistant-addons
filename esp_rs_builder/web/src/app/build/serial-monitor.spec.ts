import { vi } from 'vitest';
import { MonitorState, SerialLike, SerialMonitor, SerialPortLike } from './serial-monitor';

const enc = new TextEncoder();

/** A fake port whose readable stream is fed by the test. */
function fakePort(failOpen = false) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const port = {
    opened: 0,
    closed: 0,
    readable: null as ReadableStream<Uint8Array> | null,
    async open() {
      if (failOpen) throw new Error('nope');
      port.opened++;
      port.readable = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
    },
    async close() {
      port.closed++;
      port.readable = null;
    },
    feed: (s: string) => controller.enqueue(enc.encode(s)),
    lose: () => controller.error(new Error('device lost')),
  };
  return port;
}

function setup(ports: ReturnType<typeof fakePort>[], granted: ReturnType<typeof fakePort>[] = []) {
  const data: string[] = [];
  const states: [MonitorState, string | undefined][] = [];
  const serial: SerialLike = {
    requestPort: async () => ports[0] as unknown as SerialPortLike,
    getPorts: async () => granted as unknown as SerialPortLike[],
  };
  const m = new SerialMonitor(serial, { data: (t) => data.push(t), state: (s, n) => states.push([s, n]) }, { retryMs: 10, maxRetries: 3 });
  return { m, data, states };
}

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe('SerialMonitor', () => {
  it('connects, delivers text and disconnects', async () => {
    const p = fakePort();
    const { m, data, states } = setup([p]);
    await m.connect();
    p.feed('INFO - hi\n');
    await tick();
    expect(data.join('')).toBe('INFO - hi\n');
    expect(states.map((s) => s[0])).toEqual(['disconnected', 'connecting', 'connected']);
    await m.disconnect();
    expect(p.closed).toBeGreaterThan(0);
    expect(states[states.length - 1][0]).toBe('disconnected');
  });

  it('reports a port that cannot be opened', async () => {
    const { m, states } = setup([fakePort(true)]);
    await m.connect();
    const last = states[states.length - 1];
    expect(last[0]).toBe('disconnected');
    expect(last[1]).toContain('Cannot open');
  });

  it('reconnects when the port is lost and the device comes back', async () => {
    const p = fakePort();
    const { m, data, states } = setup([p]);
    await m.connect();
    p.lose();
    await tick(40);
    expect(states.some((s) => s[0] === 'reconnecting')).toBe(true);
    expect(states[states.length - 1][0]).toBe('connected');
    expect(p.opened).toBe(2);
    p.feed('INFO - again\n');
    await tick();
    expect(data.join('')).toContain('again');
    await m.disconnect();
  });

  it('gives up after the retry limit', async () => {
    const p = fakePort();
    const { m, states } = setup([p]);
    await m.connect();
    p.lose();
    p.open = async () => {
      throw new Error('gone');
    };
    await tick(120);
    const last = states[states.length - 1];
    expect(last[0]).toBe('disconnected');
    expect(last[1]).toContain('did not come back');
    vi.restoreAllMocks();
  });
});
