// @ts-nocheck -- ported from ui/test/secrets.test.js
import { expect, test } from 'vitest';
import { maskSecretsText, moveToSecret, secretCompletion, suggestSecretName, validSecretName } from './secrets';
import { toYaml } from './model';

const assert = {
  ok: (v, m) => expect(v, m).toBeTruthy(),
  equal: (a, b, m) => expect(a, m).toBe(b),
  deepEqual: (a, b) => expect(a).toEqual(b),
  match: (a, re) => expect(a).toMatch(re),
  notEqual: (a, b) => expect(a).not.toBe(b),
};

const names = ['wifi_password', 'wifi_ssid', 'mqtt_pass'];

test('completion after "!secret " offers matching names', () => {
  const r = secretCompletion('    password: !secret wi', names);
  assert.equal(r.offset, 'password: !secret '.length + 4 - 0);
  assert.deepEqual(r.options.map((o) => o.label), ['wifi_password', 'wifi_ssid']);
  assert.equal(secretCompletion('password: !secret ', names).options.length, 3);
  assert.equal(secretCompletion('password: !secret zz', names), null);
  assert.equal(secretCompletion('password: hello', names), null);
});

test('completion offers the tag after a lone "!"', () => {
  const r = secretCompletion('  password: !', names);
  assert.deepEqual(r.options, [{ label: '!secret', apply: '!secret ' }]);
  assert.equal(r.offset, '  password: '.length);
  assert.equal(secretCompletion('  password: !', []), null);
  assert.equal(secretCompletion('  password: !lambda', names), null);
});

test('masking hides values, keeps names and comments', () => {
  const m = maskSecretsText('# note\nwifi_password: dummy-value\nssid: "dummy-two"\n');
  assert.ok(!m.includes('dummy-value') && !m.includes('dummy-two'));
  assert.ok(m.includes('# note') && m.includes('wifi_password:') && m.includes('ssid:'));
});

test('masking also hides continuation lines of multi-line values', () => {
  const m = maskSecretsText(['a: |-', '  line-one', '  line-two', 'b: "x"', ''].join(String.fromCharCode(10)));
  assert.ok(!m.includes('line-one') && !m.includes('line-two') && !m.includes('"x"'));
  assert.ok(m.includes('a:') && m.includes('b:'));
});

test('names are validated and suggested uniquely', () => {
  assert.ok(validSecretName('a_1'));
  assert.ok(!validSecretName('file') && !validSecretName('a b') && !validSecretName(''));
  assert.equal(suggestSecretName('wifi.password', []), 'wifi_password');
  assert.equal(suggestSecretName('wifi_password', ['wifi_password', 'wifi_password_2']), 'wifi_password_3');
  assert.equal(suggestSecretName('...', []), 'secret');
});

test('move to secrets rewrites the literal and the emitter writes the tag', () => {
  const obj = { key: 'dummy-value', ssid: 'net' };
  assert.equal(moveToSecret(obj, 'key', 'wifi_password'), 'dummy-value');
  assert.deepEqual(obj.key, { $secret: 'wifi_password' });
  assert.equal(moveToSecret(obj, 'missing', 'x'), null);
  const yaml = toYaml({ wifi: obj });
  assert.ok(yaml.includes('key: !secret wifi_password'));
  assert.ok(!yaml.includes('dummy-value'));
});
