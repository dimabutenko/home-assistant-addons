// ngx-vflow 3.0.1 gives the hit stroke of every line a static style="". Angular writes it with setAttribute and the CSP
// (no 'unsafe-inline') blocks it: the lines cannot be hovered or clicked. The rule is in src/styles.scss instead.
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'node_modules/ngx-vflow/fesm2022/ngx-vflow.mjs';
const attribute = /(\\n\s*)?style=\\"fill: none; stroke: transparent; pointer-events: stroke\\"/g;
const source = readFileSync(file, 'utf8');
const found = source.match(attribute)?.length ?? 0;
if (found === 2) writeFileSync(file, source.replace(attribute, ''));
else if (!source.includes('data-v-interactive-edge') || source.includes('pointer-events: stroke\\"')) {
  throw new Error(`patch.mjs: ${found} of 2 style attributes found in ${file}: look at the new version of ngx-vflow`);
}
