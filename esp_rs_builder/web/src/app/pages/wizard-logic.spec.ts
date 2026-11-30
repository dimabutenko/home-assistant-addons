import { BoardSchema } from '../api/types';
import {
  chipOf,
  chipsOf,
  filterBoards,
  freeSecretName,
  idFromFileName,
  moreInfoUrl,
  onboardLed,
  sectionsOf,
  shortDescription,
  starterYaml,
  typedId,
  wifiProblem,
} from './wizard-logic';

const C6: BoardSchema = { id: 'esp32c6', label: 'ESP32-C6', tags: ['generic', 'Wi-Fi'], wifi: true };
const S3: BoardSchema = { id: 'esp32s3', label: 'ESP32-S3', tags: ['generic'], wifi: true };
const XIAO: BoardSchema = {
  id: 'xiao_esp32c6',
  label: 'Seeed XIAO ESP32-C6',
  chip_base: 'esp32c6',
  featured: true,
  tags: ['USB-C'],
  wifi: true,
  description: 'Seeed Studio XIAO ESP32-C6 (14-pin). Pin map verified against https://wiki.example.com/xiao, the schematic.',
  onboard: [
    { id: 'user_led', gpio: 15, active_low: true },
    { id: 'boot_button', gpio: 9, active_low: true },
  ],
};
const BOARDS = [S3, XIAO, C6];
const ids = (list: BoardSchema[]) => list.map((b) => b.id);

describe('board catalog', () => {
  it('groups boards into chip families labelled by the chip-level schema', () => {
    expect(chipOf(XIAO)).toBe('esp32c6');
    expect(chipOf(S3)).toBe('esp32s3');
    expect(chipsOf(BOARDS)).toEqual([
      { id: 'esp32c6', label: 'ESP32-C6' },
      { id: 'esp32s3', label: 'ESP32-S3' },
    ]);
  });

  it('search matches label, id, chip and tags; the chip filter narrows further', () => {
    expect(ids(filterBoards(BOARDS, '', ''))).toEqual(['esp32s3', 'xiao_esp32c6', 'esp32c6']);
    expect(ids(filterBoards(BOARDS, 'seeed', ''))).toEqual(['xiao_esp32c6']);
    expect(ids(filterBoards(BOARDS, 'usb-c', ''))).toEqual(['xiao_esp32c6']);
    expect(ids(filterBoards(BOARDS, 'esp32c6', ''))).toEqual(['xiao_esp32c6', 'esp32c6']);
    expect(ids(filterBoards(BOARDS, '', 'esp32s3'))).toEqual(['esp32s3']);
    expect(filterBoards(BOARDS, 'seeed', 'esp32s3')).toEqual([]);
  });

  it('puts featured boards in their own section and sorts both by label', () => {
    const { featured, other } = sectionsOf(BOARDS);
    expect(ids(featured)).toEqual(['xiao_esp32c6']);
    expect(ids(other)).toEqual(['esp32c6', 'esp32s3']);
  });

  it('shortens descriptions and only offers https links', () => {
    expect(shortDescription(XIAO.description)).toBe('Seeed Studio XIAO ESP32-C6 (14-pin)');
    expect(shortDescription(undefined)).toBe('');
    expect(shortDescription('x'.repeat(200), 20)).toHaveLength(20);
    expect(moreInfoUrl({ ...XIAO, url: 'https://own.example/page' })).toBe('https://own.example/page');
    expect(moreInfoUrl(XIAO)).toBe('https://wiki.example.com/xiao');
    expect(moreInfoUrl({ ...XIAO, url: 'javascript:alert(1)', description: '' })).toBeNull();
    expect(moreInfoUrl({ ...XIAO, url: 'http://insecure.example', description: '' })).toBeNull();
    expect(moreInfoUrl(C6)).toBeNull();
  });
});

describe('names', () => {
  it('normalises typed ids but keeps a trailing dash while typing', () => {
    expect(typedId('Living Room')).toBe('living-room');
    expect(typedId('living-')).toBe('living-');
    expect(typedId('--A_b')).toBe('a-b');
    expect(typedId('x'.repeat(80))).toHaveLength(63);
  });

  it('derives an id from an imported file name', () => {
    expect(idFromFileName('Kitchen Light.yaml')).toBe('kitchen-light');
    expect(idFromFileName('a.YML')).toBe('a');
  });
});

describe('Wi-Fi secrets', () => {
  it('never reuses an existing secret name', () => {
    expect(freeSecretName('wifi_ssid', [])).toBe('wifi_ssid');
    expect(freeSecretName('wifi_ssid', ['wifi_ssid'])).toBe('wifi_ssid_2');
    expect(freeSecretName('wifi_ssid', ['wifi_ssid', 'wifi_ssid_2'])).toBe('wifi_ssid_3');
  });

  it('checks the limits of the wifi component', () => {
    expect(wifiProblem('', 'dummy-value')).toMatch(/network name/);
    expect(wifiProblem('x'.repeat(33), 'dummy-value')).toMatch(/32/);
    expect(wifiProblem('Net', 'short')).toMatch(/8/);
    expect(wifiProblem('Net', 'x'.repeat(64))).toMatch(/63/);
    expect(wifiProblem('Net', 'dummy-value')).toBeNull();
  });
});

describe('starterYaml', () => {
  it('writes name and board only for a chip without secrets', () => {
    expect(starterYaml({ id: 'bench', board: C6 })).toBe('name: bench\nboard: esp32c6\n');
  });

  it('refers to Wi-Fi through !secret and adds status_led on the on-board LED', () => {
    const yaml = starterYaml({ id: 'bench', board: XIAO, wifi: { ssid: 'wifi_ssid', password: 'wifi_password' } });
    expect(yaml).toBe(
      [
        'name: bench',
        'board: xiao_esp32c6',
        '',
        'wifi:',
        '  ssid: !secret wifi_ssid',
        '  password: !secret wifi_password',
        '',
        'status_led:',
        '  pin: 15',
        '  inverted: true',
        '',
      ].join('\n'),
    );
  });

  it('skips Wi-Fi on a chip without it and the LED when nothing is wired', () => {
    const yaml = starterYaml({ id: 'a', board: { ...C6, wifi: false }, wifi: { ssid: 's', password: 'p' } });
    expect(yaml).not.toContain('wifi');
    expect(onboardLed(C6)).toBeNull();
    expect(onboardLed({ ...C6, onboard: [{ id: 'boot_button', gpio: 9 }] })).toBeNull();
    const plain = starterYaml({ id: 'a', board: { ...C6, onboard: [{ id: 'led', gpio: 8 }] } });
    expect(plain).toContain('status_led:\n  pin: 8\n');
    expect(plain).not.toContain('inverted');
    expect(plain).not.toContain('switch');
  });

  it('quotes ids that YAML would read as another type', () => {
    expect(starterYaml({ id: '123', board: C6 })).toContain('name: "123"');
    expect(starterYaml({ id: 'yes', board: C6 })).toContain('name: "yes"');
    expect(starterYaml({ id: '1e3', board: C6 })).toContain('name: "1e3"');
    expect(starterYaml({ id: 'a-1', board: C6 })).toContain('name: a-1');
  });
});
