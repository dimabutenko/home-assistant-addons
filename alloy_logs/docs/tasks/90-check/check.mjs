// The rates on the lines of the pipeline graph (task 90) in headless Edge over the DevTools protocol, against a patched
// Alloy. Run by run.sh. Usage: node check.mjs <work folder> <light|dark>. The lines are made up: 4 a second, half "odd".
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12436', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12436/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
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

let n = 0;
const push = setInterval(() => fetch('http://127.0.0.1:12439/loki/api/v1/push', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ streams: [{ stream: { job: 'made-up' }, values: [[`${Date.now()}000000`, n++ % 2 ? 'odd line' : 'even line']] }] }),
}).catch((e) => console.log(`push: ${e.message}`)), 250);

// Which requests of the graph stream are open.
const streams = new Map();
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/api/v0/web/graph')) streams.set(m.params.requestId, 'open');
  if (['Network.loadingFinished', 'Network.loadingFailed'].includes(m.method) && streams.has(m.params.requestId)) streams.set(m.params.requestId, 'closed');
});
const labels = () => js(`[...document.querySelectorAll('f-connection.line')].map((e) => e.getAttribute('data-line').replace(/:forward_to$/, '') + ' = ' + (e.querySelector('.line-rate')?.textContent.trim() ?? '-'))`);

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
await send('Page.navigate', { url: URL_ });
await sleep(13000);
report('rates', await labels());
report('spoken', await js(`document.querySelector('f-connection.line').getAttribute('aria-label')`));
report('streams', [...streams.values()]);
await shot(`graph-${scheme}`);
await js(`[...document.querySelectorAll('mat-button-toggle button')].find((b) => b.textContent.includes('Left to right')).click()`);
await sleep(1500);
await shot(`graph-lr-${scheme}`);
const at = await js(`(() => { const r = document.querySelector('.line-rate').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
await click(at[0], at[1]);
report('click on a rate opens', await text('.details h2'));
await send('Page.navigate', { url: `${URL_}#/live/loki.relabel.tag` });
await sleep(2000);
report('streams away from the graph', [...streams.values()]);
if (scheme === 'dark') {
  const stop = new AbortController();
  const answer = await fetch('http://127.0.0.1:12430/api/v0/web/graph?window=5', { signal: stop.signal });
  const { value } = await answer.body.getReader().read();
  stop.abort();
  writeFileSync(`${work}/graph-answer.txt`, value);
  report('answer', new TextDecoder().decode(value));
}
clearInterval(push);
report('console', problems);
ws.close();
edge.kill();
process.exit(0);
