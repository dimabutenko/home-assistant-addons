// Serves the built page and keeps the cube address in the data folder.
// `--dev`: listen on localhost only and keep data in C:/temp or /tmp, for use on a PC.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeMac } from './src/cube.js';

/** Ingress and the Supervisor watchdog both come from this address. */
const SUPERVISOR = '172.30.32.2';
const DIST = fileURLToPath(new URL('./dist/', import.meta.url));
const FILES = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/app.js': ['app.js', 'text/javascript'],
    '/style.css': ['style.css', 'text/css'],
};

async function readMac(file) {
    try {
        return normalizeMac(JSON.parse(await readFile(file, 'utf8')).mac);
    } catch {
        return null;
    }
}

export function createApp({ dataDir, allowed = null }) {
    const cubeFile = join(dataDir, 'cube.json');
    return createServer(async (request, response) => {
        const reply = (status, type, body) => {
            response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
            response.end(body);
        };
        try {
            const remote = request.socket.remoteAddress?.replace('::ffff:', '');
            if (allowed && remote !== allowed) return reply(403, 'text/plain', 'forbidden');

            const path = request.url.split('?')[0];
            if (path === '/health') return reply(200, 'text/plain', 'ok');

            if (path === '/api/cube' && request.method === 'GET') {
                return reply(200, 'application/json', JSON.stringify({ mac: await readMac(cubeFile) }));
            }
            if (path === '/api/cube' && request.method === 'PUT') {
                let body = '';
                for await (const chunk of request) {
                    body += chunk;
                    if (body.length > 200) return reply(413, 'text/plain', 'too large');
                }
                let mac = null;
                try {
                    mac = normalizeMac(JSON.parse(body).mac);
                } catch {
                    // Not JSON: rejected below.
                }
                if (!mac) return reply(400, 'text/plain', 'bad address');
                await writeFile(cubeFile, JSON.stringify({ mac }));
                return reply(204, 'text/plain');
            }

            const file = Object.hasOwn(FILES, path) ? FILES[path] : null;
            if (!file || request.method !== 'GET') return reply(404, 'text/plain', 'not found');
            return reply(200, file[1], await readFile(join(DIST, file[0])));
        } catch (error) {
            console.error(error);
            return reply(500, 'text/plain', 'error');
        }
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const dev = process.argv.includes('--dev');
    createApp({ dataDir: dev ? tmpdir() : '/data', allowed: dev ? null : SUPERVISOR })
        .listen(8099, dev ? '127.0.0.1' : '0.0.0.0', () => console.log('Listening on port 8099'));
}
