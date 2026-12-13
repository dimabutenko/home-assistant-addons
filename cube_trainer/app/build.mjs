// Bundles the page into dist/.
import * as esbuild from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await cp('src/index.html', 'dist/index.html');
await cp('src/style.css', 'dist/style.css');

const options = {
    entryPoints: ['src/main.js'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    outfile: 'dist/app.js',
};

await esbuild.build({ ...options, minify: true });
