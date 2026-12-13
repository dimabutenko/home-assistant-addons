// The language of the UI. The English text is the key; ru.js holds the Russian one, what is missing there stays English.
// Effect and garland names are never translated: Home Assistant calls them by name.
'use strict';

let LANG = 'en';
try { LANG = localStorage.getItem('lang') === 'ru' ? 'ru' : 'en'; } catch { /* no storage */ }

const fill = (s, vars) => vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const T = (s, vars) => fill(LANG === 'ru' && has(RU, s) ? RU[s] : s, vars);
const N = s => s;  // marks a text of a constant that is translated where it is shown

// A message of the add-on (the server answers in English): a whole one (RU_SERVER) or one with a name in it (RU_PATTERNS).
function TS(msg) {
  if (LANG !== 'ru') return msg;
  if (has(RU_SERVER, msg)) return RU_SERVER[msg];
  for (const [re, out] of RU_PATTERNS) {
    const m = re.exec(msg);
    if (m) return out.replace(/\$(\d)/g, (_, i) => TS(m[i]));
  }
  return T(msg);
}

// the texts that stand in index.html
function applyStaticText() {
  document.documentElement.lang = LANG;
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = T(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-title]')) e.title = T(e.dataset.i18nTitle);
}

function setLanguage(lang) {
  LANG = lang;
  try { localStorage.setItem('lang', lang); } catch { /* no storage */ }
  applyStaticText();
}
