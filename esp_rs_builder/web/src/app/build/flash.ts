import { serialSupported } from './build-logic';

export { serialSupported };

export interface FlashHooks {
  log: (line: string) => void;
  /** 0..100 */
  progress: (percent: number) => void;
}

/**
 * Flash a merged image (bootloader + partition table + app) at offset 0x0 over Web Serial (Chromium only).
 * `esptool-js` is loaded on demand so it stays out of the initial bundle. Port of `ui/lib/flash.js`.
 */
export async function flashImage(bytes: Uint8Array, hooks: FlashHooks): Promise<void> {
  if (!serialSupported()) {
    throw new Error('Web Serial is not available in this browser (use Chrome or Edge over HTTPS or localhost).');
  }
  const { ESPLoader, Transport } = await import('esptool-js');
  const serial = (navigator as unknown as { serial: { requestPort(): Promise<ConstructorParameters<typeof Transport>[0]> } }).serial;
  const port = await serial.requestPort();
  const transport = new Transport(port, false);
  const terminal = {
    clean(): void {},
    writeLine: (s: string): void => hooks.log(s),
    write: (s: string): void => hooks.log(s),
  };
  const loader = new ESPLoader({ transport, baudrate: 460800, terminal });
  try {
    const chip = await loader.main();
    hooks.log(`Connected: ${chip}`);
    await loader.writeFlash({
      fileArray: [{ data: bytes, address: 0x0 }],
      // keep the header of the merged image as built (mode / frequency / size)
      flashMode: 'keep',
      flashFreq: 'keep',
      flashSize: 'keep',
      eraseAll: false,
      compress: true,
      reportProgress: (_i, written, total) => hooks.progress(Math.round((written / total) * 100)),
    });
    await loader.after('hard_reset');
    hooks.log('Flashing finished; the device was reset.');
  } finally {
    try {
      await transport.disconnect();
    } catch {
      // the port may already be gone
    }
  }
}
