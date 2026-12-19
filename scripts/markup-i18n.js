'use strict';

/**
 * Шаг 2 локализации: разметка index.html под перевод.
 *
 * Добавляет `data-i18n` к текстовым узлам и `data-i18n-title` / `-ph` / `-aria` /
 * `-alt` к атрибутам с кириллицей. Ключ — сам русский текст (см. locales/en.js),
 * поэтому разметка читается как обычная: `data-i18n="Настройки"`.
 *
 * Скрипт идемпотентный: уже размеченные теги пропускаются. Заодно собирает
 * список уникальных ключей в `locales/html-strings.json` — по нему пишется
 * словарь и по нему же проверяется, что ничего не забыто.
 *
 * Запуск: node scripts/markup-i18n.js [--dry]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'src/index.html');
const CYR = /[\u0400-\u04FF]/;
const CHECK = process.argv.includes('--check');
const DRY = CHECK || process.argv.includes('--dry');

const ATTR_NAMES = {
  'title': 'data-i18n-title',
  'placeholder': 'data-i18n-ph',
  'aria-label': 'data-i18n-aria',
  'alt': 'data-i18n-alt'
};

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line++;
  return line;
}

const text = fs.readFileSync(FILE, 'utf8');

// Пропускаем <script>, <style> и комментарии: там текст не для перевода.
const skip = [];
for (const m of text.matchAll(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi)) {
  skip.push([m.index, m.index + m[0].length]);
}
for (const m of text.matchAll(/<!--[\s\S]*?-->/g)) {
  skip.push([m.index, m.index + m[0].length]);
}
const inSkip = (index) => skip.some(([start, end]) => index >= start && index < end);

function tagAround(text, index) {
  const start = text.lastIndexOf('<', index);
  if (start < 0) return null;
  const end = text.indexOf('>', index);
  if (end < 0) return null;
  return { start, end, text: text.slice(start, end + 1) };
}

const insertions = [];
const keys = new Map(); // ключ → { kind, count, first }
const skipped = [];     // элементы со смешанным содержимым — им нужен другой приём

function addKey(key, kind, index) {
  if (!keys.has(key)) {
    keys.set(key, { key, kind, count: 0, line: lineAt(text, index) });
  }
  const item = keys.get(key);
  item.count++;
  if (kind === 'attr') item.kind = 'attr';
}

// --- текстовые узлы ---
for (const m of text.matchAll(/>([^<>]*)</g)) {
  const raw = m[1];
  if (!CYR.test(raw) || !raw.trim()) continue;
  if (inSkip(m.index)) continue;
  const openStart = text.lastIndexOf('<', m.index);
  if (openStart < 0) continue;
  const openTag = text.slice(openStart, m.index);
  // Уже размечено — пропускаем. Проверять надо и `data-i18n-label`: без этого
  // повторный прогон дописывал второй такой же атрибут в тот же тег.
  if (/\bdata-i18n(-label)?\s*=/.test(openTag)) continue;
  const name = (/^<([a-zA-Z][\w-]*)/.exec(openTag) || [])[1];
  if (!name) continue;

  // `apply()` заменяет textContent целиком, поэтому элемент с детьми получает
  // `data-i18n-label`: меняется только первый текстовый узел, а `<b>` со
  // значением остаётся на месте.
  const nextTag = text.slice(m.index).match(/^>[^<>]*<([^<>]*)>/);
  const closes = nextTag && nextTag[1].indexOf('/' + name) === 0;
  const key = raw.trim();
  if (!closes) {
    insertions.push({ pos: m.index, text: ' data-i18n-label="' + escapeAttr(key) + '"' });
    skipped.push({ line: lineAt(text, m.index), tag: openTag.slice(0, 40), text: key });
    addKey(key, 'label', m.index);
    continue;
  }

  insertions.push({ pos: m.index, text: ' data-i18n="' + escapeAttr(key) + '"' });
  addKey(key, 'text', m.index);
}

// --- атрибуты ---
const attrRe = /\b(title|placeholder|aria-label|alt)="([^"]*)"/g;
for (const m of text.matchAll(attrRe)) {
  if (!CYR.test(m[2])) continue;
  if (inSkip(m.index)) continue;
  const marker = ATTR_NAMES[m[1]];
  const tag = tagAround(text, m.index);
  if (!tag) continue;
  if (tag.text.includes(marker)) continue; // уже размечено
  const value = m[2];
  insertions.push({
    pos: m.index + m[0].length,
    text: ' ' + marker + '="' + escapeAttr(value) + '"'
  });
  addKey(value, 'attr', m.index);
}

// Уже размеченные ключи тоже входят в каталог: повторный прогон не должен
// стирать html-strings.json только потому, что новых вставок больше нет.
for (const m of text.matchAll(/\bdata-i18n(?:-(label|title|ph|aria|alt))?="([^"]*)"/g)) {
  if (inSkip(m.index)) continue;
  const key = m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  if (CYR.test(key)) addKey(key, !m[1] ? 'text' : m[1] === 'label' ? 'label' : 'attr', m.index);
}

// --- применение ---
insertions.sort((a, b) => b.pos - a.pos);
let out = text;
for (const ins of insertions) {
  out = out.slice(0, ins.pos) + ins.text + out.slice(ins.pos);
}

// Проверка: число открывающих и закрывающих тегов не изменилось.
function tagCount(source) {
  return {
    open: (source.match(/<[a-zA-Z][^>]*>/g) || []).length,
    close: (source.match(/<\/[a-zA-Z][^>]*>/g) || []).length
  };
}
const before = tagCount(text);
const after = tagCount(out);
const balanced = before.open === after.open && before.close === after.close;

const list = Array.from(keys.values()).sort((a, b) => a.line - b.line);

if (CHECK) {
  if (insertions.length) {
    console.error('Без разметки перевода в index.html: %d. Подробности: node scripts/markup-i18n.js --dry', insertions.length);
    process.exitCode = 1;
  }
  return;
}

if (!DRY) {
  fs.writeFileSync(FILE, out, 'utf8');
  fs.mkdirSync(path.join(ROOT, 'locales'), { recursive: true });
  fs.writeFileSync(
    path.join(ROOT, 'locales/html-strings.json'),
    JSON.stringify(list, null, 1),
    'utf8'
  );
}

console.log('%s: вставок %d, уникальных ключей %d', DRY ? '(dry)' : 'записано', insertions.length, list.length);
console.log('теги: было %d/%d, стало %d/%d %s',
  before.open, before.close, after.open, after.close, balanced ? 'ок' : 'РАСХОЖДЕНИЕ');
const byKind = {};
insertions.forEach((ins) => {
  const kind = ins.text.includes('data-i18n=') ? 'text' : 'attr';
  byKind[kind] = (byKind[kind] || 0) + 1;
});
console.log('по видам:', JSON.stringify(byKind));
console.log('пропущено (смешанное содержимое): %d', skipped.length);
skipped.slice(0, 10).forEach((s) => console.log('  строка %d <%s> %s', s.line, s.tag, JSON.stringify(s.text)));
console.log('\nпервые 20 ключей:');
list.slice(0, 20).forEach((k) => console.log('  %d [%s] %s', k.line, k.kind, JSON.stringify(k.key)));
if (!DRY) console.log('\nключи: locales/html-strings.json');
