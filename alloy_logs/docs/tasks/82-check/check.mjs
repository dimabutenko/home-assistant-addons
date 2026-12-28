// Change and delete a definition of a reusable block (task 82) in headless Edge over the DevTools protocol. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';


const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12447', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12447/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return pending.get(m.id)(m);
  if (m.method === 'Page.javascriptDialogOpening') {
    console.log(`DIALOG: ${m.params.type} ${m.params.message}`);
    send('Page.handleJavaScriptDialog', { accept: true });
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level !== 'verbose') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
    problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  pending.set(++id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  const late = setTimeout(() => reject(new Error(`no answer: ${method} ${JSON.stringify(params).slice(0, 200)}`)), 20000);
  const done = pending.get(id);
  pending.set(id, (m) => { clearTimeout(late); done(m); });
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', pointerType: 'mouse', ...more });
const move = async (x, y, buttons = 0) => { await mouse('mouseMoved', x, y, { buttons }); await sleep(60); };
const click = async (x, y) => { await move(x, y); await mouse('mousePressed', x, y, { clickCount: 1 }); await mouse('mouseReleased', x, y, { clickCount: 1 }); await sleep(150); };
const key = async (name, code, text) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, windowsVirtualKeyCode: code, ...(text && { text }) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, windowsVirtualKeyCode: code });
  await sleep(150);
};

const shot = async (name) => writeFileSync(`${work}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
const report = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value.replace(/\n/g, ' | ') : JSON.stringify(value)}`);
const all = (selector) => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`);
const count = (selector) => js(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim() ?? ''`);
const type = async (selector, value) => {
  await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.value = ${JSON.stringify(value)};
    e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};

let visit = 0;
const open = async () => {
  await send('Page.navigate', { url: `${URL_}?n=${++visit}#/process/loki.process.journal` });
  await sleep(2500);
};
const act = async (selector, nth = 0) => {
  const found = await js(`(() => { const e = document.querySelectorAll(${JSON.stringify(selector)})[${nth}]; e?.click(); return !!e; })()`);
  if (!found) report('NO ELEMENT', `${selector} ${nth}`);
  await sleep(600);
};
const press = async (selector, label) => {
  const found = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((b) => b.innerText.trim().includes(${JSON.stringify(label)}) && !b.disabled); e?.click(); return !!e; })()`);
  if (!found) report('NO BUTTON', label);
  await sleep(700);
};
const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
const rows = () => all('.stages li');

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  const go = async (hash) => {
    await send('Page.navigate', { url: `${URL_}?n=${++visit}${hash}` });
    await sleep(2500);
  };
  const api = () => fetch(URL_ + 'api/pipeline').then((r) => r.json());
  const stages = () => all('.stages .stage .pick strong');
  const failures = () => all('.definition .failure, app-side .failure');
  const expanded = () => js(`[...document.querySelectorAll('.expanded .diff .add, .expanded .diff .del')]
    .map((e) => e.className[0] + e.textContent.slice(1).trimEnd())`);
  const pick = async (title) => press('.stages .stage .pick', title);
  const save = async () => {
    await press('app-side .actions .save', 'Save');
    await sleep(2500);
    report('saved', [await text('.banner.saved'), await text('app-side .failure')]);
  };
  const overflow = () => js(`[document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('.definition *, app-side .make-row > *')].some((e) => e.getBoundingClientRect().right > innerWidth)]`);

  await size(1500, 900);
  await go('#/process/loki.process.journal');
  report('1 links', await all('.block-links a'));
  await act('.stages .stage.block .pick');
  report('1 link of the place', await all('.edit-definition'));
  await act('.edit-definition');
  await sleep(1500);
  report('2 heading', await text('.stages h2'));
  report('2 params', await all('.params .make-row b, .params .make-row small'));
  report('2 places', await all('.places li'));
  report('2 stages', await stages());
  report('2 no review without a change', await count('.review-block'));
  await act('.stages .stage .arrow[aria-expanded]');
  report('2 inner', await stages());
  await shot(`page-${scheme}`);

  // A changed stage: the form of the multiline stage, into the draft.
  await pick('Multiline');
  await type('app-side app-block-form input[type=number], app-side app-block-form input[inputmode=numeric]', '128');
  await sleep(300);
  report('3 buttons', await all('app-side app-block-form .actions button'));
  await press('app-side app-block-form .apply', 'Apply');
  await sleep(1000);
  report('3 draft', [await count('.review-block'), await failures()]);

  // Reordered and removed: the outer match stays, its inner stages move.
  await pick('Decolorize');
  await act('app-side .delete');
  await sleep(1000);
  await pick('Multiline');
  await act('app-side [aria-label="Move down"]');
  await sleep(1000);
  report('4 removed and moved', await stages());

  // Added at the end of the definition, as text.
  await press('.stage-actions .add-stage', 'Add stage');
  await act('app-side .stage-type');
  await press('mat-option', 'empty');
  await type('app-side .code-input', 'stage.label_drop {\n  values = ["filename"]\n}');
  await press('app-side .apply', 'Add');
  await sleep(1000);
  report('5 added', await stages());
  await press('.definition .undo', 'Undo');
  report('5 undone', await stages());
  await press('.stage-actions .add-stage', 'Add stage');
  await act('app-side .stage-type');
  await press('mat-option', 'empty');
  await type('app-side .code-input', 'stage.label_drop {\n  values = ["${drop}"]\n}');
  await press('app-side .apply', 'Add');
  await sleep(1000);
  report('6 a name which is not declared yet', await failures());

  // A new parameter, required, and a removed one.
  await type('.new-param', 'drop');
  await type('.new-label', 'Dropped label');
  await press('.definition .add-param', 'Add');
  await sleep(800);
  await act('.params .remove-param', 1);
  report('7 value which stays', await js(`document.querySelector('.stays').value`));
  await act('.remove-confirm');
  await sleep(800);
  report('7 params', await all('.params .make-row b, .params .make-row small'));
  report('7 failures', await failures());
  await shot(`draft-${scheme}`);

  await press('.definition .review-block', 'Review');
  await sleep(800);
  report('8 asks', await all('.values mat-label'));
  report('8 off without a value', [await failures(), await count('app-side .save')]);
  await type('.values .for-all input', 'filename');
  await type('.values .for-one input', 'stream');
  await sleep(1200);
  report('8 failures', await failures());
  report('8 expanded', await expanded());
  report('8 files', await all('app-side app-review .file h3'));
  await shot(`review-${scheme}`);
  await save();
  await sleep(1500);
  let now = await api();
  report('9 files', now.files[0].source);
  report('9 definition', now.blocks[0].source);
  report('9 no draft', [await count('.review-block'), await count('.banner.pending')]);

  await size(390, 800, true);
  await go('#/block/app');
  report('10 390 px: overflow', await overflow());
  await shot(`phone-${scheme}`);
  await act('.delete-block');
  await sleep(1500);
  report('10 390 px: overflow of the review', await overflow());
  report('10 failures', await failures());
  report('10 expanded', await expanded());
  await shot(`delete-${scheme}`);
  await save();
  await sleep(2000);
  now = await api();
  report('11 after delete', [now.blocks?.length ?? 0, await js('location.hash')]);
  report('11 file', now.files[0].source);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
