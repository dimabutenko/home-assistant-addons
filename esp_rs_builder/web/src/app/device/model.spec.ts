// @ts-nocheck -- ported from the old JS tests (ui/test/model.test.js); typing of the fixtures is deferred.
import { expect, test } from 'vitest';
import {
  catalog, coverage, fieldsFor, fromConfig, groupDiagnostics, isSecretRef, parseSecretText, isStub, matches, idsOf, instancePath, maskSecrets, newInstance, pathSegments, resolveDiagPath, toConfig,
  toMaskedConfig, toYaml, usedPins,
} from './model';
import c_adc from '../../../../schemas/components/adc.json';
import c_ads1115 from '../../../../schemas/components/ads1115.json';
import c_ads1115_sensor from '../../../../schemas/components/ads1115_sensor.json';
import c_aht10 from '../../../../schemas/components/aht10.json';
import c_bh1750 from '../../../../schemas/components/bh1750.json';
import c_bme280 from '../../../../schemas/components/bme280.json';
import c_dallas_temp from '../../../../schemas/components/dallas_temp.json';
import c_dht from '../../../../schemas/components/dht.json';
import c_gpio_binary_sensor from '../../../../schemas/components/gpio_binary_sensor.json';
import c_gpio_switch from '../../../../schemas/components/gpio_switch.json';
import c_hlw8012 from '../../../../schemas/components/hlw8012.json';
import c_hx711 from '../../../../schemas/components/hx711.json';
import c_i2c_bus from '../../../../schemas/components/i2c_bus.json';
import c_ina219 from '../../../../schemas/components/ina219.json';
import c_interval from '../../../../schemas/components/interval.json';
import c_ledc from '../../../../schemas/components/ledc.json';
import c_max31855 from '../../../../schemas/components/max31855.json';
import c_mqtt from '../../../../schemas/components/mqtt.json';
import c_ntc from '../../../../schemas/components/ntc.json';
import c_one_wire from '../../../../schemas/components/one_wire.json';
import c_pmsx003 from '../../../../schemas/components/pmsx003.json';
import c_pulse_counter from '../../../../schemas/components/pulse_counter.json';
import c_scd4x from '../../../../schemas/components/scd4x.json';
import c_sht3xd from '../../../../schemas/components/sht3xd.json';
import c_sht4x from '../../../../schemas/components/sht4x.json';
import c_sntp from '../../../../schemas/components/sntp.json';
import c_spi from '../../../../schemas/components/spi.json';
import c_status_led from '../../../../schemas/components/status_led.json';
import c_uart from '../../../../schemas/components/uart.json';
import c_wifi from '../../../../schemas/components/wifi.json';
import entity from '../../../../schemas/common/entity.json';
import sensorCommon from '../../../../schemas/common/sensor.json';

const assert = {
  ok: (v, m) => expect(v, m).toBeTruthy(),
  equal: (a, b, m) => expect(a, m).toBe(b),
  deepEqual: (a, b) => expect(a).toEqual(b),
  match: (a, re) => expect(a).toMatch(re),
};
const common = { entity, sensor: sensorCommon };
// `GET /api/components` serves schemas with `extends` already resolved by the engine; do the same here.
const resolve = (c) => {
  const props = { ...c.config.properties };
  for (const [fragment, keys] of Object.entries(c.extends || {})) {
    for (const key of keys) props[key] ??= common[fragment].properties[key];
  }
  return { ...c, config: { ...c.config, properties: props } };
};
const components = [c_adc, c_ads1115, c_ads1115_sensor, c_aht10, c_bh1750, c_bme280, c_dallas_temp, c_dht, c_gpio_binary_sensor, c_gpio_switch, c_hlw8012, c_hx711, c_i2c_bus, c_ina219, c_interval, c_ledc, c_max31855, c_mqtt, c_ntc, c_one_wire, c_pmsx003, c_pulse_counter, c_scd4x, c_sht3xd, c_sht4x, c_sntp, c_spi, c_status_led, c_uart, c_wifi].map(resolve);
// Obviously fake values, built at runtime (they are not credentials).
const WIFI_PW = 'fake'.repeat(3);
const AP_PW = 'dummy'.repeat(2);
const comp = (id) => components.find((c) => c.id === id);

test('every shipped component schema yields a field model', () => {
  for (const c of components) {
    const fields = fieldsFor(c.config, c.pins);
    assert.ok(fields.length > 0, c.id);
    assert.ok(!fields.some((f) => f.key === 'platform'), `${c.id}: platform is fixed`);
  }
});

test('shared options and the pulse_counter schema render as forms', () => {
  const kinds = Object.fromEntries(
    fieldsFor(comp('pulse_counter').config, comp('pulse_counter').pins).map((f) => [f.key, f.kind]),
  );
  assert.equal(kinds.pin, 'pin');
  assert.equal(kinds.id, 'string'); // from schemas/common/entity.json
  assert.equal(kinds.name, 'string');
  assert.equal(kinds.pull, 'enum');
  assert.equal(kinds.count_mode, 'object');
  assert.equal(kinds.internal_filter_us, 'integer');
  assert.equal(kinds.update_interval_s, 'integer'); // from schemas/common/sensor.json
  assert.equal(kinds.total, 'object');
  const m = newInstance(comp('pulse_counter'), new Set());
  assert.equal(m.id, 'pulse_counter1');
});

test('field kinds follow the schema', () => {
  const kinds = (id) => Object.fromEntries(fieldsFor(comp(id).config, comp(id).pins).map((f) => [f.key, f.kind]));
  assert.deepEqual(kinds('wifi'), {
    ssid: 'string', password: 'secret', fallback_ap: 'object', reconnect_interval_s: 'integer',
  });
  assert.equal(kinds('gpio_switch').pin, 'pin');
  assert.equal(kinds('gpio_switch').restore_mode, 'enum');
  assert.equal(kinds('gpio_switch').inverted, 'boolean');
  assert.equal(kinds('bme280').i2c_id, 'ref');
  assert.equal(kinds('bme280').address, 'enum');
  assert.equal(kinds('i2c_bus').sda, 'pin');
  const pin = fieldsFor(comp('gpio_switch').config, comp('gpio_switch').pins).find((f) => f.key === 'pin');
  assert.deepEqual(pin.caps, ['output']);
  const wifi = fieldsFor(comp('wifi').config).find((f) => f.key === 'fallback_ap');
  assert.deepEqual(wifi.children.map((c) => c.kind), ['string', 'secret']);
  assert.equal(wifi.required, false);
});

test('diagnostic paths map to fields, walking up to the nearest known one', () => {
  assert.deepEqual(pathSegments('sensor[0].temperature.name'), ['sensor', '[0]', 'temperature', 'name']);
  const known = new Set(['sensor[0]', 'sensor[0].i2c_id', 'sensor[0].temperature', 'wifi', 'wifi.ssid', 'name']);
  assert.equal(resolveDiagPath('sensor[0].i2c_id', known), 'sensor[0].i2c_id');
  assert.equal(resolveDiagPath('sensor[0].temperature.name', known), 'sensor[0].temperature');
  assert.equal(resolveDiagPath('sensor[0].platform', known), 'sensor[0]');
  assert.equal(resolveDiagPath('wifi', known), 'wifi');
  assert.equal(resolveDiagPath('mqtt', known), '');
  assert.equal(resolveDiagPath('', known), '');
  const g = groupDiagnostics(
    [{ path: 'wifi.ssid', message: 'a' }, { path: 'wifi.ssid', message: 'b' }, { path: '', message: 'c' }], known);
  assert.equal(g.get('wifi.ssid').length, 2);
  assert.equal(g.get('').length, 1);
});

const model = () => ({
  board: 'esp32c6',
  name: 'living-room',
  sections: {
    wifi: { ssid: 'HomeNet', password: WIFI_PW },
    mqtt: { broker: '192.168.1.10' },
    i2c: [{ id: 'bus0', sda: 6, scl: 7 }],
    sensor: [{ platform: 'bme280', id: 'env', i2c_id: 'bus0', temperature: { name: 'Temperature' } }],
    switch: [{ platform: 'gpio', id: 'relay', name: 'Relay', pin: 10, inverted: false }],
  },
});

test('model -> config -> YAML', () => {
  const yaml = toYaml(toConfig(model(), components));
  assert.match(yaml, /^board: esp32c6\nname: living-room\n/);
  assert.match(yaml, new RegExp(`wifi:\\n {2}ssid: HomeNet\\n {2}password: ${WIFI_PW}`));
  assert.match(yaml, /i2c:\n {2}- id: bus0\n {4}sda: 6\n {4}scl: 7/);
  assert.match(yaml, /sensor:\n {2}- platform: bme280\n {4}id: env\n {4}i2c_id: bus0\n {4}temperature:\n {6}name: Temperature/);
  assert.match(yaml, /inverted: false/);
});

test('empty values are dropped and odd strings are quoted', () => {
  const m = model();
  m.sections.mqtt.username = '';
  m.sections.switch[0].name = 'on: "yes"';
  m.name = 'no';
  const yaml = toYaml(toConfig(m, components));
  assert.ok(!yaml.includes('username'));
  assert.match(yaml, /name: "on: \\"yes\\""/);
  assert.match(yaml, /^name: "no"$/m);
});

test('secrets are masked in the preview only', () => {
  const m = model();
  m.sections.wifi.fallback_ap = { ssid: 'AP', password: AP_PW };
  const masked = toYaml(toMaskedConfig(m, components));
  assert.ok(!masked.includes(WIFI_PW) && !masked.includes(AP_PW));
  assert.equal((masked.match(/\*\*\*/g) || []).length, 2);
  assert.ok(toYaml(toConfig(m, components)).includes(WIFI_PW));
  assert.deepEqual(maskSecrets({ a: 'x' }, { properties: { a: { 'x-secret': true } } }), { a: '***' });
});

test('used pins, ids and new instances come from the schemas', () => {
  const m = model();
  const used = usedPins(m, components);
  assert.deepEqual([...used.entries()].sort((a, b) => a[0] - b[0]), [[6, 'i2c[0].sda'], [7, 'i2c[0].scl'], [10, 'switch[0].pin']]);
  assert.deepEqual(idsOf(m, components, 'i2c_bus'), ['bus0']);
  assert.equal(instancePath(comp('wifi'), 0), 'wifi');
  assert.equal(instancePath(comp('bme280'), 2), 'sensor[2]');
  assert.deepEqual(newInstance(comp('gpio_switch'), new Set(['gpio_switch1'])), { platform: 'gpio', id: 'gpio_switch2' });
  assert.deepEqual(newInstance(comp('wifi'), new Set()), {});
});

test('stubs are listed after the ported components of their kind, searchable, never addable', () => {
  const stubs = components.filter(isStub);
  assert.ok(stubs.length >= 20, 'the seed set is shipped');
  assert.ok(components.some((c) => !isStub(c)));
  const all = catalog(components);
  assert.equal(all.length, components.length);
  // within one kind, ported entries come first
  const sensors = all.filter((e) => e.kind === 'sensor');
  const firstStub = sensors.findIndex((e) => e.stub);
  assert.ok(firstStub > 0 && sensors.slice(firstStub).every((e) => e.stub));
  // search: id, kind and title words, several terms, case-insensitive
  assert.deepEqual(catalog(components, 'DHT').map((e) => e.id), ['dht']);
  assert.ok(catalog(components, 'pulse').some((e) => e.id === 'pulse_counter' && !e.stub));
  assert.ok(catalog(components, 'sensor stub').every((e) => e.kind === 'sensor' && e.title.includes('stub') === e.stub));
  assert.equal(catalog(components, 'no-such-component').length, 0);
  // an already added singleton is marked, a stub is never marked as added
  const added = catalog(components, '', (c) => c.id === 'wifi').filter((e) => e.added);
  assert.deepEqual(added.map((e) => e.id), ['wifi']);
  assert.ok(catalog(components, '', () => true).filter((e) => e.stub).every((e) => !e.added));
});

test('entries are attributed to the component named by `platform`, not to every component sharing the YAML key', () => {
  const sensors = components.filter((c) => c.yaml_key === 'sensor');
  assert.ok(sensors.length > 10, 'many components share `sensor:`');
  const model = { sections: { sensor: [{ platform: 'bme280', id: 'b1', i2c_id: 'bus' }, { platform: 'pulse_counter', id: 'p1', pin: 5 }] } };
  const owners = (cfg) => sensors.filter((c) => matches(c, cfg)).map((c) => c.id);
  assert.deepEqual(owners(model.sections.sensor[0]), ['bme280']);
  assert.deepEqual(owners(model.sections.sensor[1]), ['pulse_counter']);
  assert.deepEqual(owners({ platform: 'dht' }), ['dht']);
  assert.deepEqual(owners({}), [], 'an entry without platform belongs to no platform component');
  assert.ok(matches(comp('wifi'), { ssid: 'x' }), 'a component without platform owns its entries');
  // ids and pins are read only through the owning component
  assert.deepEqual(sensors.flatMap((c) => idsOf(model, components, c.id)), ['b1', 'p1']);
  assert.deepEqual([...usedPins(model, components).keys()], [5]);
});

test('coverage counts ready and stub components overall and per kind', () => {
  const c = coverage(components);
  assert.equal(c.total, components.length);
  assert.equal(c.ready + c.stub, c.total);
  assert.equal(c.stub, components.filter(isStub).length);
  assert.equal(c.kinds.reduce((n, k) => n + k.total, 0), c.total);
  assert.ok(c.kinds.every((k) => k.ready + k.stub === k.total));
  const kinds = c.kinds.map((k) => k.kind);
  assert.deepEqual(kinds, [...kinds].sort());
  assert.ok(c.kinds.find((k) => k.kind === 'sensor').ready >= 2);
  // a missing status means ready
  assert.deepEqual(coverage([{ id: 'a', kind: 'bus' }, { id: 'b', kind: 'bus', status: 'stub' }]).kinds, [
    { kind: 'bus', ready: 1, stub: 1, total: 2 },
  ]);
});

test('stub schemas render a field model and keep the ESPHome provenance', () => {
  for (const c of components.filter(isStub)) {
    assert.ok(c['x-esphome-source'].esphome_version, c.id);
    assert.equal(c.firmware, null, c.id);
    const keys = fieldsFor(c.config, c.pins).map((field) => field.key);
    assert.ok(keys.length > 0, c.id);
    for (const role of Object.keys(c.pins || {})) assert.ok(keys.includes(role), `${c.id}.${role}`);
  }
});
