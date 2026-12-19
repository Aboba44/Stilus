'use strict';

/**
 * Проверка покрытия словаря: каждый ключ из разметки обязан быть в en.js.
 *
 * Ключ — русский текст, поэтому «забыл перевести» выглядит не как пустая
 * кнопка, а как русская подпись среди английских. Скрипт ловит именно это.
 *
 * Запуск: node scripts/i18n-check.js [--strict]
 *   --strict — падать и на неиспользованных ключах (мусор в словаре).
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EN = require(path.join(ROOT, 'src/locales/en.js'));
const STRICT = process.argv.includes('--strict');

const CYR = /[\u0400-\u04FF]/;
const used = new Map(); // ключ → откуда

function add(key, where) {
  if (!key) return;
  const clean = key.trim();
  if (!CYR.test(clean)) return; // английские подписи в словаре не нужны
  if (!used.has(clean)) used.set(clean, where);
}

// --- разметка ---
// Сам словарь не обнаружит текст, у которого ещё нет data-i18n.
const markup = require('child_process').spawnSync(process.execPath,
  [path.join(__dirname, 'markup-i18n.js'), '--check'], { stdio: 'inherit' });
if (markup.status !== 0) process.exit(1);
const html = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');
for (const m of html.matchAll(/\bdata-i18n(?:-label|-title|-ph|-aria|-alt)?="([^"]*)"/g)) {
  add(m[1], 'index.html');
}

// --- код: t('...') и plural(...) ---
const jsFiles = fs.readdirSync(path.join(ROOT, 'src/js'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => 'src/js/' + f);
jsFiles.push('main.js');

for (const rel of jsFiles) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    for (const m of line.matchAll(/\b[Tt]\(\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1].replace(/\\'/g, "'"), rel);
    for (const m of line.matchAll(/\b[Tt]\(\s*"((?:[^"\\]|\\.)*)"/g)) add(m[1], rel);
    for (const m of line.matchAll(/\bplural\(\s*[^,]+,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'/g)) {
      add(m[1] + '|' + m[2] + '|' + m[3], rel);
    }
    // count(n, 'озеро', 'озера', 'озёр') → ключ '{n} озеро|{n} озера|{n} озёр'
    for (const m of line.matchAll(/\bcount\(\s*[^,]+,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'/g)) {
      add('{n} ' + m[1] + '|{n} ' + m[2] + '|{n} ' + m[3], rel);
    }
  });
}

// Названия передаются в T(name) при построении списка биомов.
const climate = fs.readFileSync(path.join(ROOT, 'src/js/climate.js'), 'utf8');
const labels = /const BIOME_LABELS\s*=\s*\[([^\]]+)\]/.exec(climate);
if (!labels) throw Error('Не найден список BIOME_LABELS');
for (const m of labels[1].matchAll(/['"]([^'"]+)['"]/g)) add(m[1], 'BIOME_LABELS');

const missing = [];
for (const [key, where] of used) {
  if (EN[key] === undefined) missing.push({ key, where });
}

const unused = Object.keys(EN).filter((key) => !used.has(key));

console.log('ключей в разметке и коде: %d', used.size);
console.log('записей в en.js: %d', Object.keys(EN).length);
console.log('НЕ переведено: %d', missing.length);
missing.slice(0, 40).forEach((m) => console.log('  [%s] %s', m.where, JSON.stringify(m.key)));
if (unused.length) {
  console.log('не используется сейчас (%d) — возможно, из будущих шагов:', unused.length);
  unused.slice(0, 20).forEach((key) => console.log('  %s', JSON.stringify(key)));
}

if (missing.length || (STRICT && unused.length)) {
  process.exit(1);
}
console.log('покрытие: полное');
