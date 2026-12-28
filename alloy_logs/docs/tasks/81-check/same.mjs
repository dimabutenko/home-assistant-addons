// Usage: node same.mjs <folder> <folder>. The files of the two expansions are equal, comments and layout aside.
import { readdirSync, readFileSync } from 'node:fs';

const [before, after] = process.argv.slice(2);
// The made-up files have no `//` inside a string.
const bare = (folder, name) => readFileSync(`${folder}/${name}`, 'utf8').replace(/\/\/.*/g, '').replace(/\s+/g, ' ').trim();
const names = readdirSync(before).filter((n) => n.endsWith('.alloy'));
const differ = names.filter((name) => bare(before, name) !== bare(after, name));
console.log(differ.length || !names.length ? `DIFFERENT: ${differ.join(', ')}` : `the same stages before and after: ${names.join(', ')}`);
