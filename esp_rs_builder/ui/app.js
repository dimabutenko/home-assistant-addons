// ESP RS Builder UI. Everything is rendered from the board / component schemas served by the
// builder-server; nothing here knows a specific component or board. State lives in memory only.
import {
  firmwareUrl, followJob, listSecrets, loadSchemas, parseYaml, putSecret, readSecretsFile, startBuild, validate, writeSecretsFile,
} from './lib/api.js';
import { maskSecretsText, moveToSecret, secretCompletion, suggestSecretName, validSecretName } from './lib/secrets.js';
import { flashImage, serialSupported } from './lib/flash.js';
import {
  catalog, coverage, fieldPath, fieldsFor, fromConfig, groupDiagnostics, idsOf, instancePath, isSecretRef, isStub, matches, newInstance,
  parseSecretText, secretText, toConfig, toYaml, usedPins,
} from './lib/model.js';
import { pinLabel, pinoutSvg } from './lib/pinout.js';
import { lineRange, toMarkers } from './lib/yamlpos.js';

const $ = (id) => document.getElementById(id);
const LOG_MAX = 2000;

const state = {
  boards: [],
  components: [],
  model: { board: '', name: 'my-device', sections: {}, extra: {} },
  text: '', // the YAML text = source of truth; the model is rebuilt from it (`/api/parse`) and rewrites it
  locked: false, // forms are read-only while the text is not parsed into the model
  parseError: null, // {message, line, column} while the text does not parse
  diags: [],
  secretNames: [], // names only; values are never kept outside the open secrets dialog
  activePin: null, // {path, caps} of the focused pin field
  jobId: null,
  busy: false,
};
let knownPaths = new Set();
let editor = null;
const MODE_KEY = 'esp_rs_builder.view_mode'; // the mode only: never YAML or secrets

const board = () => state.boards.find((b) => b.id === state.model.board);
const yamlText = () => `${toYaml(toConfig(state.model, state.components))}\n`;

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids) e.append(kid);
  return e;
}

// ---------- form rendering ----------

function setValue(obj, key, value) {
  if (value === undefined || value === '') delete obj[key];
  else obj[key] = value;
}

function renderField(f, obj, path, comp) {
  const wrap = el('div', { class: 'field', 'data-path': path });
  const label = el('label', {}, el('span', { class: f.required ? 'req' : '' }, f.title));
  const changed = () => update();
  let input;
  let extra = null; // node placed after the input (pin label hint)
  const def = f.default !== undefined ? `default: ${f.default}` : '';

  switch (f.kind) {
    case 'object': {
      const sub = el('div', { class: 'sub' });
      const draw = () => {
        sub.replaceChildren();
        if (obj[f.key]) for (const c of f.children) sub.append(renderField(c, obj[f.key], fieldPath(path, c.key), comp));
      };
      if (f.required) {
        obj[f.key] ??= {};
        wrap.append(el('strong', {}, f.title));
      } else {
        const cb = el('input', {
          type: 'checkbox',
          onchange: () => {
            if (cb.checked) obj[f.key] = {};
            else delete obj[f.key];
            draw();
            update();
          },
        });
        cb.checked = Boolean(obj[f.key]);
        wrap.append(el('label', {}, el('span', {}, `${f.title} `), cb));
      }
      draw();
      wrap.append(sub);
      return wrap;
    }
    case 'boolean':
      input = el('input', { type: 'checkbox', onchange: () => { obj[f.key] = input.checked; changed(); } });
      input.checked = obj[f.key] ?? f.default ?? false;
      break;
    case 'enum': {
      input = el('select', {
        onchange: () => {
          setValue(obj, f.key, input.value === '' ? undefined : JSON.parse(input.value));
          changed();
        },
      });
      input.append(el('option', { value: '' }, f.default !== undefined ? `(${def})` : '(not set)'));
      for (const o of f.options) {
        const opt = el('option', { value: JSON.stringify(o) }, String(o));
        if (obj[f.key] === o) opt.selected = true;
        input.append(opt);
      }
      break;
    }
    case 'ref':
      input = el('select', { 'data-ref': f.target, onchange: () => { setValue(obj, f.key, input.value); changed(); } });
      fillRefOptions(input, f.target, obj[f.key]);
      break;
    case 'integer':
    case 'number':
    case 'pin':
      input = el('input', {
        type: 'number', min: f.min, max: f.max, step: f.kind === 'number' ? 'any' : '1',
        placeholder: def, 'data-pin': f.kind === 'pin' ? '1' : undefined,
        oninput: () => { setValue(obj, f.key, input.value === '' ? undefined : Number(input.value)); changed(); },
      });
      if (f.kind === 'pin') {
        input.addEventListener('focus', () => { state.activePin = { path, caps: f.caps }; drawPinout(); });
      }
      if (typeof obj[f.key] === 'number') input.value = obj[f.key];
      if (f.kind === 'pin') {
        const hint = el('span', { class: 'pin-label' });
        const showLabel = () => { hint.textContent = pinLabel(board(), Number(input.value)) ?? ''; };
        input.addEventListener('input', showLabel);
        showLabel();
        extra = hint;
      }
      break;
    default: // string, secret
      input = el('input', {
        type: f.kind === 'secret' ? 'password' : 'text', placeholder: def, autocomplete: 'off',
        minlength: f.minLength, maxlength: f.maxLength, pattern: f.pattern,
      });
      // A `!secret name` value is shown and typed as such (task 14 adds the picker); anything else is a literal.
      input.value = isSecretRef(obj[f.key]) ? secretText(obj[f.key]) : (obj[f.key] ?? '');
      input.addEventListener('input', () => {
        const ref = parseSecretText(input.value);
        setValue(obj, f.key, ref ?? input.value);
        // `!secret` typed with a bad name is only a literal string: say so instead of building it into the firmware.
        wrap.classList.toggle('invalid', !ref && /^!\s*secret/i.test(input.value));
        changed();
      });
      if (isSecretRef(obj[f.key])) input.type = 'text';
      if (f.key === 'id') input.addEventListener('change', refreshRefs);
  }
  label.append(input);
  if (extra) label.append(extra);
  wrap.append(label);
  if (f.kind === 'secret') {
    // The tools depend on the value (literal -> "Move to secrets", reference -> chip): redraw them while typing.
    const host = el('div', {}, secretTools(f, obj, comp));
    input.addEventListener('input', () => host.replaceChildren(secretTools(f, obj, comp)));
    wrap.append(host);
  }
  wrap.append(el('div', { class: 'msgs' }));
  return wrap;
}

// ---------- secret picker of a form field (task 14) ----------

/** Re-draw the forms after a model change made by a picker, then regenerate the text. */
function applyPick() {
  renderCards();
  update();
}

/** "use secret...", clear, "move to secrets" and inline creation for an `x-secret` field. */
function secretTools(f, obj, comp) {
  const box = el('div', { class: 'secret-tools' });
  const msg = el('span', { class: 'msg error' });
  const value = obj[f.key];
  const ref = isSecretRef(value);
  const sel = el('select', { 'aria-label': `Use a stored secret for ${f.title}` });
  sel.append(el('option', { value: '' }, 'use secret...'));
  for (const n of state.secretNames) sel.append(el('option', { value: n }, n));
  sel.append(el('option', { value: '\u0000new' }, 'new secret...'));
  if (ref) sel.value = state.secretNames.includes(value.$secret) ? value.$secret : '';
  const creator = el('div', { class: 'secret-new', hidden: true });
  sel.addEventListener('change', () => {
    if (sel.value === '') return;
    if (sel.value === '\u0000new') {
      sel.value = '';
      creator.hidden = false;
      creator.querySelector('input[type=password]').focus();
      return;
    }
    obj[f.key] = { $secret: sel.value };
    applyPick();
  });
  box.append(sel);
  if (ref) {
    box.append(el('span', { class: 'secret-chip' }, secretText(value)),
      el('button', { type: 'button', class: 'secondary', onclick: () => { delete obj[f.key]; applyPick(); } }, 'Clear'));
  } else if (typeof value === 'string' && value !== '') {
    box.append(el('button', {
      type: 'button',
      class: 'secondary',
      title: 'Store this value as a secret and write !secret instead',
      onclick: async () => {
        const text = state.text;
        await refreshSecretNames(false); // fresh list: never overwrite a secret added elsewhere
        const name = suggestSecretName(`${comp.yaml_key}_${f.key}`, state.secretNames);
        try {
          await putSecret(name, value);
        } catch (e) {
          msg.textContent = `Cannot store the secret: ${e.message}`;
          return;
        }
        await refreshSecretNames(false);
        if (state.text !== text) { // the YAML changed during the request: do not rewrite it from a stale model
          msg.textContent = `Stored as "${name}", but the YAML changed meanwhile; pick it again.`;
          return;
        }
        moveToSecret(obj, f.key, name);
        applyPick();
      },
    }, 'Move to secrets'), el('span', { class: 'hint' }, 'A literal value is visible in the YAML; prefer a secret.'));
  }
  const nameIn = el('input', { placeholder: 'secret name', 'aria-label': 'New secret name', autocomplete: 'off', maxlength: '64' });
  nameIn.value = suggestSecretName(`${comp.yaml_key}_${f.key}`, state.secretNames);
  const valIn = el('input', { type: 'password', placeholder: 'value', 'aria-label': 'New secret value', autocomplete: 'new-password' });
  creator.append(nameIn, valIn, el('button', {
    type: 'button',
    onclick: async () => {
      if (!validSecretName(nameIn.value)) {
        msg.textContent = 'The name may only contain letters, digits and underscores (max 64).';
        return;
      }
      const text = state.text;
      await refreshSecretNames(false);
      if (state.secretNames.includes(nameIn.value)) {
        msg.textContent = `A secret named "${nameIn.value}" already exists: pick it in the list or choose another name.`;
        return;
      }
      try {
        await putSecret(nameIn.value, valIn.value);
      } catch (e) {
        msg.textContent = `Cannot store the secret: ${e.message}`;
        return;
      }
      const name = nameIn.value;
      valIn.value = '';
      await refreshSecretNames(false);
      if (state.text !== text) {
        msg.textContent = `Stored as "${name}", but the YAML changed meanwhile; pick it again.`;
        return;
      }
      obj[f.key] = { $secret: name };
      applyPick();
    },
  }, 'Create'));
  box.append(msg);
  return el('div', {}, box, creator);
}

/** Reload the names (after a save); `redraw` re-renders the pickers and re-validates (unknown names get marked). */
async function refreshSecretNames(redraw = true) {
  try {
    state.secretNames = await listSecrets();
  } catch {
    state.secretNames = [];
  }
  if (redraw) {
    renderCards();
    runValidate();
  }
}

/** CodeMirror completion source: `!secret ` + stored names. */
function completionSource(ctx) {
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);
  const hit = secretCompletion(before, state.secretNames);
  if (!hit) return null;
  return { from: line.from + hit.offset, options: hit.options, filter: false };
}

// ---------- secrets dialog ----------

const sec = { raw: null, shown: false, dirty: false }; // raw = the file text, only while the dialog is open

function secretsMsg(text, bad = false) {
  const m = $('secrets-msg');
  m.textContent = text;
  m.className = `msg${bad ? ' error' : ''}`;
}

function drawSecretsText() {
  const ta = $('secrets-text');
  ta.value = sec.shown ? sec.raw : maskSecretsText(sec.raw ?? '');
  ta.readOnly = !sec.shown;
  $('secrets-save').disabled = !sec.shown || !sec.dirty;
  $('secrets-show').textContent = sec.shown ? 'Hide values' : 'Show values';
}

async function loadSecretsFile() {
  const raw = await readSecretsFile();
  if (!$('secrets-dialog').open) return; // closed while loading: keep no values around
  sec.raw = raw;
  sec.dirty = false;
  drawSecretsText();
}

async function openSecrets() {
  secretsMsg('');
  sec.shown = false;
  $('secrets-show').disabled = false;
  $('secrets-dialog').showModal();
  try {
    await loadSecretsFile();
  } catch (e) {
    sec.raw = null;
    $('secrets-text').value = '';
    $('secrets-text').readOnly = true;
    $('secrets-save').disabled = true;
    $('secrets-show').disabled = true; // never edit blind: saving would overwrite a file that could not be read
    secretsMsg(`Cannot read the secrets file: ${e.message}`, true);
  }
}

function discardOk() {
  return !sec.dirty || confirm('Discard the unsaved changes of the secrets file?');
}

function wipeSecrets() {
  sec.raw = null;
  sec.shown = false;
  sec.dirty = false;
  $('secrets-text').value = '';
  $('secrets-text').readOnly = true;
  $('secrets-save').disabled = true;
  $('secrets-show').textContent = 'Show values';
  $('secret-add').reset();
}

function initSecretsDialog() {
  const dlg = $('secrets-dialog');
  $('open-secrets').addEventListener('click', openSecrets);
  dlg.addEventListener('cancel', (ev) => { if (!discardOk()) ev.preventDefault(); });
  dlg.addEventListener('close', wipeSecrets);
  $('secrets-close').addEventListener('click', () => { if (discardOk()) dlg.close(); });
  $('secrets-show').addEventListener('click', () => {
    if (sec.raw === null) return;
    if (sec.shown && !discardOk()) return;
    if (sec.shown) sec.dirty = false;
    sec.shown = !sec.shown;
    drawSecretsText();
    secretsMsg('');
  });
  $('secrets-text').addEventListener('input', () => {
    if (!sec.shown) return;
    sec.dirty = $('secrets-text').value !== sec.raw;
    $('secrets-save').disabled = !sec.dirty;
  });
  $('secrets-save').addEventListener('click', async () => {
    if (!sec.shown || sec.raw === null) return; // only a file that was read and is open for editing may be written
    const text = $('secrets-text').value;
    try {
      await writeSecretsFile(text);
    } catch (e) {
      return secretsMsg(`Not saved: ${e.message}`, true);
    }
    if (!$('secrets-dialog').open) return refreshSecretNames();
    sec.raw = text;
    sec.dirty = false;
    drawSecretsText();
    secretsMsg('Saved.');
    refreshSecretNames();
  });
  $('secret-add').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = $('secret-add-name').value;
    if (!validSecretName(name)) return secretsMsg('The name may only contain letters, digits and underscores (max 64).', true);
    if (sec.dirty) return secretsMsg('Save or discard the edits of the file first.', true);
    try {
      await putSecret(name, $('secret-add-value').value);
      await loadSecretsFile();
    } catch (e) {
      return secretsMsg(`Not saved: ${e.message}`, true);
    }
    $('secret-add').reset();
    secretsMsg(`Secret "${name}" saved.`);
    refreshSecretNames();
  });
}

function fillRefOptions(select, target, current) {
  select.replaceChildren(el('option', { value: '' }, '(not set)'));
  for (const id of idsOf(state.model, state.components, target)) {
    const opt = el('option', { value: id }, id);
    if (id === current) opt.selected = true;
    select.append(opt);
  }
}

function refreshRefs() {
  for (const sel of document.querySelectorAll('select[data-ref]')) fillRefOptions(sel, sel.dataset.ref, sel.value);
  update();
}

function renderCards() {
  const cards = $('cards');
  cards.replaceChildren();
  state.activePin = null;
  knownPaths = new Set(['board', 'name']);
  for (const comp of state.components) {
    const sec = state.model.sections[comp.yaml_key];
    if (sec === undefined) continue;
    const items = comp.singleton ? [sec] : sec;
    items.forEach((cfg, i) => {
      if (!matches(comp, cfg)) return; // another component with the same YAML key owns this entry
      const base = instancePath(comp, i);
      knownPaths.add(base);
      const fields = fieldsFor(comp.config, comp.pins);
      const registerPaths = (list, prefix) => {
        for (const f of list) {
          const p = fieldPath(prefix, f.key);
          knownPaths.add(p);
          if (f.children) registerPaths(f.children, p);
        }
      };
      registerPaths(fields, base);
      knownPaths.add(`${base}.platform`);
      const card = el('div', { class: 'card', 'data-path': base });
      card.append(
        el('div', { class: 'card-head' },
          el('h3', {}, comp.title || comp.id),
          el('button', { type: 'button', class: 'link', onclick: () => removeInstance(comp, i) }, 'Remove')),
        el('div', { class: 'msgs' }));
      for (const f of fields) card.append(renderField(f, cfg, fieldPath(base, f.key), comp));
      cards.append(card);
    });
  }
}

function removeInstance(comp, index) {
  if (comp.singleton) delete state.model.sections[comp.yaml_key];
  else state.model.sections[comp.yaml_key].splice(index, 1);
  renderCards();
  fillCatalog();
  update();
}

const STUB_HINT = 'Not implemented yet: the ESPHome option names are imported, the firmware module is missing (docs/PORTING.md).';

/** The "add component" list: ported components have an Add button, stubs are greyed out with a badge. */
function fillCatalog() {
  const list = $('catalog');
  list.replaceChildren();
  const added = (c) => c.singleton && state.model.sections[c.yaml_key] !== undefined;
  const entries = catalog(state.components, $('search').value, added);
  for (const e of entries) {
    if (e.stub) {
      list.append(el('li', { class: 'stub', 'aria-disabled': 'true', title: STUB_HINT },
        el('span', {}, e.title), el('span', { class: 'badge' }, 'not implemented'), el('span', { class: 'kind' }, e.kind)));
    } else {
      list.append(el('li', {},
        el('button', { type: 'button', disabled: e.added, onclick: () => addComponent(e.id) }, e.added ? 'Added' : 'Add'),
        el('span', {}, e.title), el('span', { class: 'kind' }, e.kind)));
    }
  }
  if (!entries.length) list.append(el('li', { class: 'empty' }, 'No component matches.'));
}

/** Ported vs. not-yet-ported components per kind. */
function renderCoverage() {
  const c = coverage(state.components);
  $('coverage-summary').textContent = `${c.ready} of ${c.total} components are implemented; ${c.stub} are ESPHome stubs (option names only).`;
  const row = (cells, tag = 'td') => el('tr', {}, ...cells.map((v) => el(tag, {}, String(v))));
  $('coverage').replaceChildren(
    el('thead', {}, row(['Kind', 'Ready', 'Stub', 'Total'], 'th')),
    el('tbody', {}, ...c.kinds.map((k) => row([k.kind, k.ready, k.stub, k.total]))),
    el('tfoot', {}, row(['All', c.ready, c.stub, c.total])),
  );
}

function addComponent(id) {
  const comp = state.components.find((c) => c.id === id);
  if (!comp || isStub(comp)) return;
  const ids = new Set(state.components.flatMap((c) => idsOf(state.model, state.components, c.id)));
  const cfg = newInstance(comp, ids);
  if (comp.singleton) state.model.sections[comp.yaml_key] = cfg;
  else (state.model.sections[comp.yaml_key] ??= []).push(cfg);
  renderCards();
  fillCatalog();
  update();
}

// ---------- pinout ----------

function drawPinout() {
  const b = board();
  const host = $('pinout');
  if (!b) {
    host.textContent = '';
    return;
  }
  host.innerHTML = pinoutSvg(b, usedPins(state.model, state.components), state.activePin?.caps || []);
}

$('pinout').addEventListener('click', (ev) => {
  const g = ev.target.closest('.pin');
  if (!g || !state.activePin || state.locked) return;
  const input = document.querySelector(`[data-path="${CSS.escape(state.activePin.path)}"] input`);
  if (!input) return;
  input.value = g.dataset.gpio;
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

// ---------- diagnostics ----------

function showDiagnostics() {
  for (const m of document.querySelectorAll('.msgs')) m.replaceChildren();
  for (const f of document.querySelectorAll('.field.invalid')) f.classList.remove('invalid');
  const groups = groupDiagnostics(state.diags, knownPaths);
  for (const [path, list] of groups) {
    const target = path ? document.querySelector(`[data-path="${CSS.escape(path)}"]`) : null;
    const box = target?.querySelector(':scope > .msgs, :scope > label > .msgs, :scope > .card-head ~ .msgs');
    if (!target) continue;
    if (list.some((d) => d.severity === 'error')) target.classList.add('invalid');
    for (const d of list) (box ?? target).append(el('p', { class: `msg ${d.severity}` }, d.message));
  }
  const ul = $('diags');
  ul.replaceChildren();
  if (!state.diags.length) ul.append(el('li', {}, 'No problems found.'));
  for (const d of state.diags) {
    ul.append(el('li', { class: d.severity }, d.message, d.path ? el('code', {}, ` (${d.path})`) : ''));
  }
  $('build').disabled = state.busy || Boolean(state.parseError) || state.diags.some((d) => d.severity === 'error');
}

// ---------- update loop ----------

let timer = 0;
let ctl = null;
let parseTimer = 0;
let parseCtl = null;

/**
 * The forms and the header inputs are read-only while the text is not (yet) in the model: a text edit waits for
 * its parse, and a syntax error keeps them locked. A visual edit then can never overwrite unparsed text.
 */
function setLocked(on) {
  state.locked = on;
  $('visual-body').toggleAttribute('inert', on);
  $('name').disabled = on;
  $('board').disabled = on;
}

/** A visual edit: regenerate the text from the model (the model is the fresher side here). */
function update() {
  if (state.locked) return;
  state.text = yamlText();
  editor?.setText(state.text);
  drawPinout();
  clearTimeout(parseTimer);
  clearTimeout(timer);
  timer = setTimeout(runValidate, 400);
}

/** A text edit: parse (debounced) and rebuild the model; on a syntax error keep the last good model. */
function onCodeChange(text) {
  state.text = text;
  setLocked(true);
  clearTimeout(timer);
  clearTimeout(parseTimer);
  parseTimer = setTimeout(runParse, 300);
}

function setParseError(err) {
  state.parseError = err;
  setLocked(true);
  $('config').classList.toggle('locked', Boolean(err));
  $('locked-note').hidden = !err;
  const box = $('code-error');
  box.hidden = !err;
  box.textContent = err ? `YAML error${err.line ? ` at line ${err.line}, column ${err.column ?? 1}` : ''}: ${err.message}` : '';
}

async function runParse() {
  parseCtl?.abort();
  parseCtl = new AbortController();
  const text = state.text;
  let res;
  try {
    res = await parseYaml(text, parseCtl.signal);
  } catch (e) {
    if (e.name === 'AbortError') return;
    state.diags = [{ severity: 'error', path: '', message: `Parse request failed: ${e.message}` }];
    return showDiagnostics();
  }
  if (text !== state.text) return; // edited meanwhile; a newer parse is pending
  if (!res.ok) {
    setParseError(res.error);
    const r = res.error.line ? lineRange(text, res.error.line, res.error.column ?? 1) : lineRange(text, 1);
    editor.setDiagnostics([{ ...r, severity: 'error', message: res.error.message }]);
    state.diags = [{ severity: 'error', path: '', message: `YAML syntax error: ${res.error.message}` }];
    return showDiagnostics();
  }
  setParseError(null);
  setLocked(false);
  state.model = fromConfig(res.config, state.components);
  syncHeader();
  renderCards();
  fillCatalog();
  drawPinout();
  runValidate();
}

/** Header inputs follow the model after a text edit. */
function syncHeader() {
  const known = state.boards.some((b) => b.id === state.model.board);
  $('board').value = known ? state.model.board : '';
  if ($('name').value !== state.model.name) $('name').value = state.model.name;
}

async function runValidate() {
  ctl?.abort();
  ctl = new AbortController();
  const text = state.text;
  try {
    state.diags = await validate(text, ctl.signal);
  } catch (e) {
    if (e.name === 'AbortError') return;
    state.diags = [{ severity: 'error', path: '', message: `Validation request failed: ${e.message}` }];
  }
  if (text !== state.text) return;
  editor?.setDiagnostics(toMarkers(text, state.diags));
  showDiagnostics();
}

// ---------- build & flash ----------

const logLines = [];
let logQueued = false;
function pushLog(line) {
  logLines.push(line);
  if (logLines.length > LOG_MAX) logLines.splice(0, logLines.length - LOG_MAX);
  if (!logQueued) {
    logQueued = true;
    requestAnimationFrame(() => {
      logQueued = false;
      const pre = $('log');
      const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
      pre.textContent = logLines.join('\n');
      if (atEnd) pre.scrollTop = pre.scrollHeight;
    });
  }
}

function setStatus(text, cls = '') {
  const s = $('status');
  s.textContent = text;
  s.className = cls;
}

async function build() {
  state.busy = true;
  $('build').disabled = true;
  $('flash').disabled = true;
  $('download').hidden = true;
  logLines.length = 0;
  $('log').textContent = '';
  setStatus('Starting build...');
  try {
    const res = await startBuild(state.text);
    if (res.status === 409) return setStatus('Another build is already running; try again when it has finished.', 'bad');
    if (res.status === 422) {
      state.diags = res.body;
      showDiagnostics();
      return setStatus('The configuration has errors; fix them first.', 'bad');
    }
    if (res.status !== 202) return setStatus(`Build request failed (HTTP ${res.status}).`, 'bad');
    state.jobId = res.body.id;
    const final = await followJob(state.jobId, { onLine: pushLog, onStatus: (s) => setStatus(`Build ${s}...`) });
    if (final === 'succeeded') {
      setStatus('Build succeeded.', 'ok');
      $('download').href = firmwareUrl(state.jobId);
      $('download').hidden = false;
      $('flash').disabled = false;
    } else {
      setStatus('Build failed; see the log.', 'bad');
    }
  } catch (e) {
    setStatus(`Build request failed: ${e.message}`, 'bad');
  } finally {
    state.busy = false;
    showDiagnostics();
  }
}

async function flash() {
  const bar = $('progress');
  $('flash').disabled = true;
  bar.hidden = false;
  bar.value = 0;
  try {
    const res = await fetch(firmwareUrl(state.jobId));
    if (!res.ok) throw new Error(`cannot download the image (HTTP ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    setStatus('Flashing... pick the serial port of the board.');
    await flashImage(bytes, { log: pushLog, progress: (p) => { bar.value = p; } });
    setStatus('Flashed. The device restarted.', 'ok');
  } catch (e) {
    setStatus(`Flashing failed: ${e.message}`, 'bad');
    pushLog(`flash error: ${e.message}`);
  } finally {
    $('flash').disabled = false;
    bar.hidden = true;
  }
}

// ---------- start ----------

async function init() {
  $('search').addEventListener('input', fillCatalog);
  $('build').addEventListener('click', build);
  $('flash').addEventListener('click', flash);
  $('name').addEventListener('input', () => { state.model.name = $('name').value; update(); });
  $('board').addEventListener('change', () => { state.model.board = $('board').value; renderCards(); update(); });
  for (const b of document.querySelectorAll('#modes button')) b.addEventListener('click', () => setMode(b.dataset.mode));
  setMode(savedMode(), false);
  editor = await makeEditor();
  editor.setCompletions(completionSource);
  initSecretsDialog();
  if (!serialSupported()) {
    $('flash').title = 'Web Serial needs Chrome or Edge (over HTTPS or localhost); use "Download .bin" instead.';
  }
  try {
    const { boards, components } = await loadSchemas();
    state.boards = boards;
    state.components = components;
  } catch (e) {
    setStatus(`Cannot reach the builder: ${e.message}`, 'bad');
    return;
  }
  await refreshSecretNames(false);
  for (const b of state.boards) $('board').append(el('option', { value: b.id }, b.label || b.chip));
  state.model.board = state.boards[0]?.id ?? '';
  $('board').value = state.model.board;
  state.model.name = $('name').value;
  $('name').closest('label').dataset.path = 'name';
  $('board').closest('label').dataset.path = 'board';
  fillCatalog();
  renderCoverage();
  renderCards();
  update();
}

// ---------- editor (CodeMirror, with a plain textarea as the fallback) ----------

async function makeEditor() {
  try {
    const { createEditor } = await import('./vendor/codemirror.js');
    return createEditor({ parent: $('editor'), doc: '', onChange: onCodeChange });
  } catch (e) {
    $('code-error').hidden = false;
    $('code-error').textContent = `The code editor could not be loaded (${e.message}); using a plain text box without highlighting.`;
    const ta = el('textarea', { id: 'plain-editor', rows: '24', spellcheck: 'false', 'aria-label': 'Device YAML' });
    ta.addEventListener('input', () => onCodeChange(ta.value));
    $('editor').append(ta);
    return { getText: () => ta.value, setText: (t) => { ta.value = t; }, setDiagnostics() {}, setCompletions() {}, focus: () => ta.focus() };
  }
}

// ---------- view modes ----------

const MODES = ['code', 'split', 'visual'];

function savedMode() {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (MODES.includes(m)) return m;
  } catch { /* storage blocked: use the default */ }
  return 'split';
}

function setMode(mode, remember = true) {
  document.querySelector('main').dataset.mode = mode;
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  if (remember) {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch { /* ignore */ }
  }
}

init();
