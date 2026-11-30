// @ts-nocheck -- ported from ui/test/editor.test.js
import { expect, test } from 'vitest';
import { fromConfig, isSecretRef, newInstance, parseSecretText, toConfig, toYaml } from './model';
import { indexPaths, lineRange, locate, toMarkers } from './yamlpos';
import bme280 from '../../../../schemas/components/bme280.json';
import gpioSwitch from '../../../../schemas/components/gpio_switch.json';
import i2cBus from '../../../../schemas/components/i2c_bus.json';
import mqtt from '../../../../schemas/components/mqtt.json';
import pulseCounter from '../../../../schemas/components/pulse_counter.json';
import wifi from '../../../../schemas/components/wifi.json';

const assert = {
  ok: (v, m) => expect(v, m).toBeTruthy(),
  equal: (a, b, m) => expect(a, m).toBe(b),
  deepEqual: (a, b, m) => expect(a, m).toEqual(b),
  match: (a, re) => expect(a).toMatch(re),
};
const components = [bme280, gpioSwitch, i2cBus, mqtt, pulseCounter, wifi];
const ready = components.filter((c) => c.status !== 'stub');

test('model -> config -> model is stable for every shipped component', () => {
  for (const c of ready) {
    const inst = newInstance(c, new Set());
    const model = { board: 'esp32c6', name: 'd', sections: { [c.yaml_key]: c.singleton ? inst : [inst] }, extra: {} };
    const cfg = toConfig(model, components);
    const back = fromConfig(cfg, components);
    assert.deepEqual(toConfig(back, components), cfg, c.id);
    assert.deepEqual(back.sections[c.yaml_key], model.sections[c.yaml_key], c.id);
  }
});

test('unknown top-level keys and unknown entry keys survive', () => {
  const cfg = {
    board: 'esp32c6', name: 'd', mystery: { a: [1, 2], b: { c: true } },
    wifi: { ssid: 's', future_option: 5 },
    sensor: [{ platform: 'nonexistent', pin: 1 }],
  };
  const model = fromConfig(cfg, components);
  assert.deepEqual(model.extra, { mystery: cfg.mystery });
  const out = toConfig(model, components);
  assert.deepEqual(out.mystery, cfg.mystery);
  assert.equal(out.wifi.future_option, 5);
  assert.deepEqual(out.sensor, cfg.sensor);
  assert.match(toYaml(out), /mystery:\n {2}a:\n {4}- 1\n {4}- 2\n {2}b:\n {4}c: true/);
});

test('a !secret reference round-trips as the tag and is not masked or quoted', () => {
  const cfg = { board: 'esp32c6', name: 'd', wifi: { ssid: 's', password: { $secret: 'wifi_password' } } };
  const model = fromConfig(cfg, components);
  assert.ok(isSecretRef(model.sections.wifi.password));
  const yaml = toYaml(toConfig(model, components));
  assert.match(yaml, /^ {2}password: !secret wifi_password$/m);
  assert.deepEqual(parseSecretText('!secret wp'), { $secret: 'wp' });
  assert.equal(parseSecretText('secret wp'), null);
  assert.equal(parseSecretText('!secret a b'), null);
});

test('empty documents and wrong shapes give an empty model, not a crash', () => {
  for (const v of [null, 5, [], 'x']) assert.deepEqual(fromConfig(v, components).sections, {});
  const m = fromConfig({ wifi: 'oops', sensor: { a: 1 } }, components);
  assert.deepEqual(m.extra, { wifi: 'oops', sensor: { a: 1 } });
});

const TEXT = [
  'board: esp32c6', // 0
  'name: d', // 1
  '# a comment', // 2
  'wifi:', // 3
  '  ssid: s', // 4
  '  password: !secret wp', // 5
  'i2c:', // 6
  '  - id: bus0', // 7
  '    sda: 6', // 8
  '    scl: 7', // 9
  'sensor:', // 10
  '- platform: bme280', // 11 (list at the key column, ESPHome style)
  '  i2c_id: bus0', // 12
  '  temperature:', // 13
  '    name: T', // 14
  '- platform: pulse_counter', // 15
  '  pin: 4', // 16
  'mqtt:', // 17
  '  broker: x', // 18
  '',
].join('\n');

test('diagnostic paths map to lines (indented and ESPHome-style lists)', () => {
  const at = (p) => locate(TEXT, p)?.line;
  assert.equal(at('board'), 0);
  assert.equal(at('wifi'), 3);
  assert.equal(at('wifi.password'), 5);
  assert.equal(at('i2c[0]'), 7);
  assert.equal(at('i2c[0].scl'), 9);
  assert.equal(at('sensor[0]'), 11);
  assert.equal(at('sensor[0].i2c_id'), 12);
  assert.equal(at('sensor[0].temperature.name'), 14);
  assert.equal(at('sensor[1]'), 15);
  assert.equal(at('sensor[1].pin'), 16);
  assert.equal(at('mqtt.broker'), 18);
});

test('an unknown path falls back to its nearest owner; ranges cover the block', () => {
  assert.equal(locate(TEXT, 'wifi.nope')?.line, 3);
  assert.equal(locate(TEXT, 'sensor[7].x')?.line, 10);
  assert.equal(locate(TEXT, ''), null);
  const idx = indexPaths(TEXT);
  assert.deepEqual(idx.get('sensor[0]'), { line: 11, endLine: 14 });
  assert.deepEqual(idx.get('sensor'), { line: 10, endLine: 16 });
  assert.deepEqual(idx.get('wifi'), { line: 3, endLine: 5 });
});

test('markers carry character offsets of the indentation-free line', () => {
  const [m] = toMarkers(TEXT, [{ severity: 'error', path: 'wifi.password', message: 'bad' }]);
  assert.equal(TEXT.slice(m.from, m.to), 'password: !secret wp');
  assert.equal(m.severity, 'error');
  const [root] = toMarkers(TEXT, [{ severity: 'warning', path: '', message: 'x' }]);
  assert.equal(TEXT.slice(root.from, root.to), 'board: esp32c6');
  assert.equal(root.severity, 'warning');
});

test('parse error positions (1-based) become a line range', () => {
  const r = lineRange(TEXT, 5, 3);
  assert.equal(TEXT.slice(r.from, r.to), 'ssid: s');
  assert.deepEqual(lineRange('a', 99, 99), { from: 1, to: 2 });
});

test('the emitter output is located consistently', () => {
  const cfg = { board: 'esp32c6', name: 'd', sensor: [{ platform: 'bme280', id: 'e', i2c_id: 'bus0' }] };
  const text = `${toYaml(cfg)}\n`;
  const at = locate(text, 'sensor[0].i2c_id');
  assert.equal(text.slice(at.from, at.to), 'i2c_id: bus0');
});

test('the emitter quotes odd keys, keeps nested lists and empty nested maps, and keeps non-string name/board', () => {
  const cfg = { name: { $secret: 'dev' }, 'a: b': 1, '#c': 2, 1: 'x', nested: [[1, 2], [3]], opt: { sub: {} } };
  const text = toYaml(toConfig({ board: 'esp32c6', name: '', sections: {}, extra: cfg }, components));
  assert.match(text, /^name: !secret dev$/m);
  assert.match(text, /^"a: b": 1$/m);
  assert.match(text, /^"#c": 2$/m);
  assert.match(text, /^"1": x$/m);
  assert.match(text, /^ {2}- \[1, 2\]$/m);
  assert.match(text, /^ {2}sub: \{\}$/m);
});

test('an empty section is a bare key and reads back as an empty section', () => {
  const model = { board: 'esp32c6', name: 'd', sections: { wifi: {}, i2c: [] }, extra: {} };
  const text = toYaml(toConfig(model, components));
  assert.match(text, /^wifi:$/m);
  assert.deepEqual(fromConfig({ board: 'esp32c6', name: 'd', wifi: null, i2c: null }, components).sections, { wifi: {}, i2c: [] });
});
