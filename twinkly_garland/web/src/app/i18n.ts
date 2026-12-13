// The language of the page. The English text is the key. Texts shared with the old page come from ../static/ru.js
// and help.js (loaded as plain scripts); the new ones of this page are below.
import { signal } from '@angular/core';

declare const RU: Record<string, string> | undefined;
declare const RU_SERVER: Record<string, string> | undefined;
declare const RU_PATTERNS: [RegExp, string][] | undefined;
declare const HELP_EN: Record<string, string> | undefined;
declare const HELP_RU: Record<string, string> | undefined;

const OWN_RU: Record<string, string> = {
  'Theme': 'Тема',
  'Light or dark': 'Светлая или тёмная',
  'mode system': 'Как в системе', 'mode light': 'Светлая', 'mode dark': 'Тёмная',
  'Density': 'Плотность',
  'Background colour of the preview': 'Цвет фона превью',
  'color azure': 'Лазурная',
  'color blue': 'Синяя',
  'color violet': 'Фиолетовая',
  'color magenta': 'Пурпурная',
  'color rose': 'Розовая',
  'color red': 'Красная',
  'color orange': 'Оранжевая',
  'color yellow': 'Жёлтая',
  'color chartreuse': 'Салатовая',
  'color green': 'Зелёная',
  'color cyan': 'Бирюзовая',
  'density 0': 'Обычная',
  'density -1': 'Плотнее',
  'density -2': 'Плотная',
  'density -3': 'Самая плотная',
  'Old page': 'Старая страница',
  'Name': 'Название',
  'Actions': 'Действия',
  'Collapse the menu': 'Свернуть меню',
  'Expand the menu': 'Развернуть меню',
  'Sections': 'Разделы',
  'Clear': 'Очистить',
  'Rename': 'Переименовать',
  'Again': 'Ещё раз',
  'Add a layer': 'Добавить слой',
  
  'Move lower': 'Опустить ниже',
  'Remove layer': 'Убрать слой',
  'Add a colour': 'Добавить цвет',
  'Remove a colour': 'Убрать цвет',
  'Add a step': 'Добавить ступень',
  'Remove a step': 'Убрать ступень',
  'Colour {n}': 'Цвет {n}',
  'Nothing yet. Press the sensor button next to a setting, or choose the colours "by a sensor".': 'Пока ничего. Нажмите кнопку сенсора у настройки или выберите цвета «по сенсору».',
  'Applied by Save.': 'Применится после сохранения.',
  'Saved and playing on {dev}.': 'Сохранено и запущено на {dev}.',
  'Whole effect': 'Эффект',
  'For all layers': 'Для всех слоёв',
  'Pattern and motion': 'Рисунок и движение',
  'Colour and brightness': 'Цвет и яркость',
  'Placement and mixing': 'Расположение и смешивание',
  'Scale': 'Шкала',
  'Reaction': 'Реакция',
  'On a jump': 'При скачке',
  'Test': 'Проверка',
  'Sensor': 'Сенсор',
  'Setting': 'Значение настройки',
  'Sensor reads': 'Сенсор показывает',
  'Cancel': 'Отмена',
  'Close': 'Закрыть',
  'Discard': 'Отбросить',
  'do nothing': 'ничего не делать',
  'the slider shows the real sensor: move it to try the effect': 'ползунок показывает настоящий сенсор: сдвиньте его, чтобы проверить эффект',
  'by hand, instead of the sensor: {value} {unit}': 'вручную вместо сенсора: {value} {unit}',
  'use the real sensor again': 'снова брать значение сенсора',
  'nothing to test: choose above what happens on a jump': 'проверять нечего: выберите выше, что делать при скачке',
  'now {value}': 'сейчас {value}',
  'from {from} to {to}': 'от {from} до {to}',
  'on a jump: {action}': 'при скачке: {action}',
  'on a jump: "{slider}" goes to {value}': 'при скачке: «{slider}» → {value}',
  'New palette': 'Новая палитра',
  '"{name}" does not exist any more.': '«{name}» больше не существует.',
  'A scan is running. Stop it and leave the page?': 'Идёт сканирование. Остановить его и уйти со страницы?',
  'Stop the scan': 'Остановить',
  'Restore': 'Восстановить',
  'Write': 'Записать',
  'Saved layout': 'Сохранённая раскладка',
  'Result for {device}': 'Результат: {device}',
};

// keys that are not English text themselves
const OWN_EN: Record<string, string> = {
  'mode system': 'As the system', 'mode light': 'Light', 'mode dark': 'Dark',
  'color azure': 'Azure', 'color blue': 'Blue', 'color violet': 'Violet', 'color magenta': 'Magenta', 'color rose': 'Rose', 'color red': 'Red', 'color orange': 'Orange', 'color yellow': 'Yellow', 'color chartreuse': 'Chartreuse', 'color green': 'Green', 'color cyan': 'Cyan', 
  'density 0': 'Normal', 'density -1': 'Denser', 'density -2': 'Dense', 'density -3': 'Densest',
};

const stored = () => { try { return localStorage.getItem('lang'); } catch { return null; } };
export const lang = signal<'en' | 'ru'>(stored() === 'ru' ? 'ru' : 'en');

export function setLang(l: 'en' | 'ru') {
  lang.set(l);
  document.documentElement.lang = l;
  try { localStorage.setItem('lang', l); } catch { /* no storage */ }
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
export const fill = (s: string, vars?: Record<string, unknown>) => vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;

// Every text of the screen starts with a capital letter, in every language; low() is for a text put inside another one.
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Marks a text of a constant that is translated where it is shown (tests/test_web_texts.py looks for it). */
export const n = (s: string) => s;

export function t(s: string, vars?: Record<string, unknown>): string {
  if (lang() !== 'ru') return fill(cap(has(OWN_EN, s) ? OWN_EN[s] : s), vars);
  const ru = has(OWN_RU, s) ? OWN_RU[s] : typeof RU !== 'undefined' && has(RU, s) ? RU[s] : s;
  return fill(cap(ru), vars);
}

/** A message of the add-on (it answers in English). */
export function tServer(msg: string): string {
  if (lang() !== 'ru') return msg;
  if (typeof RU_SERVER !== 'undefined' && has(RU_SERVER, msg)) return cap(RU_SERVER[msg]);
  if (typeof RU_PATTERNS !== 'undefined') {
    for (const [re, out] of RU_PATTERNS) {
      const m = re.exec(msg);
      if (m) return out.replace(/\$(\d)/g, (_, i) => tServer(m[Number(i)]));
    }
  }
  return t(msg);
}

export function helpText(keys: string | string[]): string | undefined {
  if (typeof HELP_EN === 'undefined') return undefined;
  const key = [keys].flat().find(k => HELP_EN![k]);
  return key && ((lang() === 'ru' && typeof HELP_RU !== 'undefined' && HELP_RU[key]) || HELP_EN[key]);
}
