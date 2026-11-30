// @ts-nocheck -- fixtures are loose component schemas
import { expect, test } from 'vitest';
import { addInstance, allIds, badgeFor, buildNav, DEVICE_SECTION, groupOf, inSection, removeInstance, validSection } from './nav-logic';
import { fromConfig, newInstance } from './model';

const comps = [
  { id: 'wifi', kind: 'network', title: 'Wi-Fi', yaml_key: 'wifi', singleton: true, config: { properties: {} } },
  { id: 'gpio_switch', kind: 'switch', title: 'GPIO switch', yaml_key: 'switch', platform: 'gpio', singleton: false, config: { properties: { id: {}, platform: { const: 'gpio' } } } },
  { id: 'bme280', kind: 'sensor', title: 'BME280', yaml_key: 'sensor', platform: 'bme280', singleton: false, config: { properties: { id: {}, platform: { const: 'bme280' } } } },
];
const cfg = {
  board: 'x', name: 'dev', wifi: { ssid: 's' },
  switch: [{ platform: 'gpio', id: 'led', name: 'LED' }],
  sensor: [{ platform: 'bme280', id: 'env' }, { platform: 'unknown' }],
};

test('navigator: singletons are core, the rest is grouped by kind, unknown platforms are not tiles', () => {
  const nav = buildNav(fromConfig(cfg, comps), comps);
  expect(nav.core.map((x) => x.key)).toEqual([DEVICE_SECTION, 'wifi']);
  expect(nav.groups.map((g) => [g.kind, g.tiles.map((x) => x.key)])).toEqual([['sensor', ['sensor[0]']], ['switch', ['switch[0]']]]);
  expect(nav.componentCount).toBe(2);
  expect(nav.groups[1].tiles[0].subtitle).toBe('LED');
  expect(groupOf('wifi', nav)).toBe('core');
  expect(groupOf('switch[0]', nav)).toBe('components');
});

test('navigator filter matches title, subtitle and kind', () => {
  const m = fromConfig(cfg, comps);
  expect(buildNav(m, comps, 'led').groups.map((g) => g.kind)).toEqual(['switch']);
  expect(buildNav(m, comps, 'sensor').groups.map((g) => g.kind)).toEqual(['sensor']);
  expect(buildNav(m, comps, 'nothing').groups).toEqual([]);
});

test('diagnostics are attributed to sections by path prefix', () => {
  expect(inSection('sensor[0].pin', 'sensor[0]')).toBe(true);
  expect(inSection('sensor[10]', 'sensor[1]')).toBe(false);
  expect(inSection('', DEVICE_SECTION)).toBe(true);
  const b = badgeFor([{ severity: 'error', path: 'wifi.ssid', message: 'm' }, { severity: 'warning', path: 'wifi', message: 'w' }], 'wifi');
  expect(b).toEqual({ errors: 1, warnings: 1 });
});

test('add and remove instances keep the model consistent', () => {
  const m = fromConfig(cfg, comps);
  const fresh = newInstance(comps[1], allIds(m, comps));
  expect(fresh).toEqual({ platform: 'gpio', id: 'gpio_switch1' });
  expect(addInstance(m, comps[1], fresh)).toBe('switch[1]');
  const nav = buildNav(m, comps);
  removeInstance(m, nav.groups[1].tiles[1].instance);
  removeInstance(m, nav.groups[1].tiles[0].instance);
  expect(m.sections['switch']).toBeUndefined();
  expect(addInstance(m, comps[0], {})).toBe('wifi');
  expect(validSection('switch[0]', buildNav(m, comps))).toBe('');
});
