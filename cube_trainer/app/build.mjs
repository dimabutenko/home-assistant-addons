// Bundles the page into dist/. With --serve, also serves it on http://localhost:8099
// (localhost counts as a secure context, so Web Bluetooth works there).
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

if (process.argv.includes('--serve')) {
    const context = await esbuild.context(options);
    await context.rebuild();
    await context.serve({ servedir: 'dist', host: '127.0.0.1', port: 8099 });
    console.log('Serving on http://localhost:8099');
} else {
    await esbuild.build({ ...options, minify: true });
}
