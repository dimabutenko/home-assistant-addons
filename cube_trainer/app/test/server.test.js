import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.js';

async function withServer(options, run) {
    const dataDir = await mkdtemp(join(tmpdir(), 'cube-test-'));
    const server = createApp({ dataDir, ...options });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        server.close();
        await rm(dataDir, { recursive: true });
    }
}

const put = (base, body) => fetch(`${base}/api/cube`, { method: 'PUT', body });
const stored = async (base) => (await (await fetch(`${base}/api/cube`)).json()).mac;

test('stores and returns the cube address', () => withServer({}, async (base) => {
    assert.equal(await stored(base), null);
    assert.equal((await put(base, '{"mac":"aa-bb-cc-dd-ee-ff"}')).status, 204);
    assert.equal(await stored(base), 'AA:BB:CC:DD:EE:FF');
}));

test('rejects bad input', () => withServer({}, async (base) => {
    for (const body of ['nonsense', 'null', '{"mac":"12"}']) assert.equal((await put(base, body)).status, 400);
    assert.equal((await put(base, 'x'.repeat(500))).status, 413);
    assert.equal(await stored(base), null);
}));

test('serves only the known files', () => withServer({}, async (base) => {
    assert.equal((await fetch(`${base}/server.js`)).status, 404);
    assert.equal((await fetch(`${base}/toString`)).status, 404);
}));

test('refuses other addresses when restricted', () => withServer({ allowed: '172.30.32.2' }, async (base) => {
    assert.equal((await fetch(`${base}/health`)).status, 403);
}));
