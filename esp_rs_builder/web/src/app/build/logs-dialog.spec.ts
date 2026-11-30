import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { SERIAL_API, LogsDialog } from './logs-dialog';
import { SerialLike, SerialPortLike } from './serial-monitor';

function setup(serial: SerialLike | null) {
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: { device: 'kitchen' } },
      { provide: SERIAL_API, useValue: serial },
    ],
  });
  const fixture = TestBed.createComponent(LogsDialog);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

function fakeSerial() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const port: SerialPortLike = {
    async open() {
      (port as { readable: ReadableStream<Uint8Array> | null }).readable = new ReadableStream({ start: (c) => (controller = c) });
    },
    async close() {
      (port as { readable: ReadableStream<Uint8Array> | null }).readable = null;
    },
    readable: null,
  };
  const serial: SerialLike = { requestPort: async () => port, getPorts: async () => [port] };
  return { serial, feed: (s: string) => controller.enqueue(new TextEncoder().encode(s)) };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

describe('LogsDialog', () => {
  it('explains when Web Serial is unavailable', () => {
    const { el } = setup(null);
    expect(q(el, 'unsupported')?.textContent).toContain('Web Serial is not available');
    expect(q(el, 'connect')).toBeNull();
  });

  it('shows live lines, filters them and clears', async () => {
    const f = fakeSerial();
    const { fixture, el } = setup(f.serial);
    q(el, 'connect')!.click();
    await wait(20);
    f.feed('\u001b[32mINFO - boot: kitchen\u001b[0m\n\u001b[31mERROR - bad\u001b[0m\nroom banner\n');
    await wait(200);
    fixture.detectChanges();
    const lines = () => Array.from(el.querySelectorAll('.ln')).map((n) => n.textContent ?? '');
    expect(lines()).toHaveLength(3);
    expect(lines()[0]).toContain('INFO - boot: kitchen');
    expect(el.querySelector('.ln .ansi-green')).not.toBeNull();
    expect(q(el, 'status')?.textContent).toContain('Connected');

    const input = q(el, 'query') as HTMLInputElement;
    input.value = 'bad';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(lines()).toHaveLength(1);

    q(el, 'clear')!.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.ln')).toHaveLength(0);

    q(el, 'disconnect')!.click();
    await wait(20);
    fixture.detectChanges();
    expect(q(el, 'connect')).not.toBeNull();
  });

  it('pause keeps the view and counts new lines', async () => {
    const f = fakeSerial();
    const { fixture, el } = setup(f.serial);
    q(el, 'connect')!.click();
    await wait(20);
    f.feed('INFO - one\n');
    await wait(200);
    q(el, 'pause')!.click();
    f.feed('INFO - two\n');
    await wait(200);
    fixture.detectChanges();
    expect(el.querySelectorAll('.ln')).toHaveLength(1);
    expect(q(el, 'status')?.textContent).toContain('1 new lines');
    q(el, 'pause')!.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.ln')).toHaveLength(2);
    fixture.destroy();
  });
});
