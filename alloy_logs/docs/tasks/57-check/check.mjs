// The "?" inside the fields (task 57), in headless Edge over the DevTools protocol. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. Nothing is saved.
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

const centre = (selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)});
  e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const tapOn = async (selector) => { const p = await centre(selector); await click(p.x, p.y); };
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
const valueOf = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.value ?? ''`);
const open = async (hash = '#/process/loki.process.journal') => {
  await send('Page.navigate', { url: 'about:blank' });
  await js('location.href');
  await send('Page.navigate', { url: URL_ + hash });
  await sleep(2000);
};
/** Clicks the element as a mouse does. */
const act = async (selector) => {
  if (!await count(selector)) return report('NO ELEMENT', selector);
  await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await sleep(350);
};
const byText = async (selector, label) => {
  const found = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((b) => b.innerText.trim().startsWith(${JSON.stringify(label)})); e?.click(); return !!e; })()`);
  if (!found) report('NO ELEMENT', `${selector} ${label}`);
  await sleep(350);
};
const stage = async (n) => { await js(`document.querySelectorAll('.row .pick')[${n}].click()`); await sleep(400); };

const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
const scroll = async (selector, block) => {
  await js(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: '${block}' })`); await sleep(300);
};
const field = '.details [data-field="selector"]';
const openWindow = async (n) => {
  await js(`[...document.querySelectorAll('.row .pick')].filter((e) => /match/i.test(e.innerText))[${n}].click()`);
  await sleep(400);
  await act(`${field} .edit-regex`);
};
const tip = () => text('.tip');
const away = async () => { await key('Escape', 27); await move(3, 300); };
/** Every field with a "?": its name and what stands in its suffix, in order; then the "?" outside the fields. */
const hints = () => js(`(() => {
  const name = (b) => b.getAttribute('aria-label').replace('Hint: ', '');
  const inside = [...document.querySelectorAll('.details mat-form-field app-help button')].map((b) => {
    const suffix = b.closest('.mat-mdc-form-field-icon-suffix');
    return name(b) + (suffix ? ':' + [...suffix.children].map((e) => e.matches('.edit-regex') ? 'pencil' : '?').join('') : ':NOT A SUFFIX');
  });
  const outside = [...document.querySelectorAll('.details app-help button')].filter((b) => !b.closest('mat-form-field')).map(name);
  return { inside, outside };
})()`);
const hint = (about) => `.details app-help button[aria-label="Hint: ${about}"]`;
/** A mouse click on the "?": what opened, and whether the control of the field stayed as it was. */
const press = async (about) => {
  if (!await count(hint(about))) return report('NO ELEMENT', hint(about));
  await away();
  await js('document.activeElement.blur()');
  await tapOn(hint(about));
  report(`click "?" of ${about}: tip, open selects, focus`, [(await tip()).slice(0, 60), await count('.mat-mdc-select-panel'),
    await js(`document.activeElement.getAttribute('aria-label') ?? document.activeElement.tagName`)]);
};
const panel = async (node) => {
  await open('');
  await js(`document.querySelector('[data-node="${node}"] .foot').click()`);
  await sleep(600);
};
const show = async (name, selector) => { await away(); await scroll(selector, 'center'); await shot(`${name}-${scheme}`); };

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 1000);

  // Text, map, select of references (component panels).
  await panel('loki.source.api.push');
  report('1 source', await hints());
  await press('forward_to');
  await show('source', '.details [data-field="forward_to"]');

  // Select, disabled field, pencil with "?" (stage.match).
  await open();
  await openWindow(0);
  await act('app-selector-editor .cancel');
  report('2 stage.match', await hints());
  await press('action');
  await press('selector');
  report('2 window stays closed', await count('mat-dialog-container'));
  await shot(`tip-${scheme}`);

  // Keyboard: from the input to the pencil to the "?", which shows the hint on focus.
  await away();
  await js(`document.querySelector('${field} input, ${field} textarea').focus()`);
  await key('Tab', 9);
  const first = await js(`document.activeElement.getAttribute('aria-label')`);
  await key('Tab', 9);
  report('3 Tab, Tab', [first, await js(`document.activeElement.getAttribute('aria-label')`), (await tip()).slice(0, 60)]);
  await shot(`keyboard-${scheme}`);

  // Chips.
  await away();
  await act('.side-head .close');
  await js(`[...document.querySelectorAll('.row .pick')].find((e) => /container_name, job|label.?drop/i.test(e.innerText))?.click()`);
  await sleep(500);
  report('rows', await all('.row .pick'));
  report('4 label_drop', await hints());
  await press('values');
  await show('chips', '.details [data-field="values"]');

  // A disabled field (a rule whose action does not allow it): its "?" still opens.
  await open('#/rules/loki.relabel.journal');
  const rules = await count('.rules .pick');
  for (let n = 0; n < rules && !await count('.details app-field.off'); n++) {
    await js(`document.querySelectorAll('.rules .pick')[${n}].click()`);
    await sleep(500);
  }
  const off = await js(`[...document.querySelectorAll('.details app-field.off')].map((e) => e.dataset.field)`);
  const dead = await js(`[...document.querySelectorAll('.details app-field.off')].find((e) => e.querySelector('mat-form-field app-help'))?.dataset.field`);
  report('4a disabled', [off, dead, await count(`.details [data-field="${dead}"] .mat-form-field-disabled`)]);
  await press(dead);
  await shot(`disabled-${scheme}`);

  // Textarea.
  await open();
  await stage(0);
  report('5 stage.replace', await hints());
  await press('Comment');
  await show('replace', '.details [data-field="expression"]');

  // Type of a new stage, then the code of an empty one.
  await open();
  await act('.add-stage');
  await press('Type');
  report('6 new stage', await hints());
  await show('new-stage', '.details .stage-type');
  await js(`document.querySelector('.details .stage-type').click()`);
  await sleep(400);
  await byText('mat-option', 'empty');
  await sleep(400);
  report('6 empty', await hints());
  await press('Code');

  // Label and the source of a new block of rules.
  await open('');
  await act('.add-component');
  report('types', await all('.details .type-item'));
  await js(`[...document.querySelectorAll('.details .type-item')].find((e) => /loki\.relabel/.test(e.innerText))?.click()`);
  await sleep(500);
  report('7 new block', await hints());
  await press('Used by the source');
  await show('new-block', '.details .label-input');

  await size(390, 800, true);
  await open();
  await openWindow(0);
  await act('app-selector-editor .cancel');
  report('8 390 px: overflow of page and panel', await js(`[document.documentElement.scrollWidth > innerWidth,
    document.querySelector('.details').scrollWidth > document.querySelector('.details').clientWidth]`));
  report('8 390 px: width of the inputs', await js(`[...document.querySelectorAll('.details app-field input, .details app-field textarea')]
    .map((e) => Math.round(e.getBoundingClientRect().width))`));
  await show('phone', field);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
