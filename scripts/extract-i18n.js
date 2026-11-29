'use strict';
// Инвентаризация строк интерфейса для локализации (шаг 0).
// Не переводит и ничего не правит — только собирает: где, что, в каком виде.
// Быстрые замечания: комментарии пропускаются, но шаблоны с ${...} помечаются,
// потому что им нужны параметры, а не голая замена текста.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CYR = /[\u0400-\u04FF]/;
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];

// Строки, которые почти наверняка данные, а не подпись: имена уезжают в .wmap.
const DATA_HINT = /(^|[^a-zA-Z])(name|docName|label)\s*[:=]/;

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line++;
  return line;
}

function tagBefore(text, index) {
  const open = text.lastIndexOf('<', index);
  if (open < 0) return '';
  const close = text.indexOf('>', open);
  if (close < 0 || close > index) return '';
  return text.slice(open, close + 1).replace(/\s+/g, ' ');
}

function ctxFromTag(tag) {
  const out = [];
  const id = /\bid="([^"]*)"/.exec(tag);
  if (id) out.push('#' + id[1]);
  const action = /\bdata-action="([^"]*)"/.exec(tag);
  if (action) out.push('[data-action=' + action[1] + ']');
  const tool = /\bdata-tool="([^"]*)"/.exec(tag);
  if (tool) out.push('[data-tool=' + tool[1] + ']');
  if (!out.length) {
    const cls = /\bclass="([^"]*)"/.exec(tag);
    if (cls) out.push('.' + cls[1].split(/\s+/)[0]);
  }
  return out.join(' ');
}

const entries = [];

function push(rel, line, kind, raw, ctx, extra) {
  entries.push(Object.assign({
    location: rel + ':' + line,
    kind,
    raw: raw.trim(),
    ctx: ctx || '',
    template: false,
    params: [],
    dataHint: false,
    srcText: '',
  }, extra || {}));
}

/**
 * Классификация для планирования: `console` — сообщения в консоль (пользователь
 * их не читает), `data` — похоже на имя/подпись, которая пишется в файл карты
 * (её переводить нельзя), `ui` — собственно интерфейс.
 */
function bucketOf(entry) {
  if (/console\.(log|error|warn|info)/.test(entry.srcText)) return 'console';
  if (entry.dataHint && !entry.srcText.includes('data-i18n')) return 'data';
  return 'ui';
}

function scanJs(rel) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const t = line.trimStart();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    if (!CYR.test(line)) return;

    const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g;
    let m;
    while ((m = re.exec(line))) {
      const raw = m[0].slice(1, -1);
      const quoted = /'|"/.test(raw);
      if (!CYR.test(raw) || quoted) continue; // кавычки внутри — вероятно склейка кода
      push(rel, i + 1, 'js-string', raw, '', { dataHint: DATA_HINT.test(line), srcText: line });
    }

    const tre = /`(?:[^`\\]|\\.)*`/g;
    while ((m = tre.exec(line))) {
      const raw = m[0].slice(1, -1);
      if (!CYR.test(raw)) continue;
      const params = Array.from(raw.matchAll(/\$\{([^}]*)\}/g)).map((p) => p[1]);
      push(rel, i + 1, 'js-template', raw, '', {
        template: params.length > 0 || raw.includes('${'),
        params,
        dataHint: DATA_HINT.test(line),
        srcText: line,
      });
    }
  });
}

function scanHtml(rel) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');

  for (const m of text.matchAll(/>([^<>]*)</g)) {
    const raw = m[1];
    if (!CYR.test(raw) || !raw.trim()) continue;
    const index = m.index + 1;
    push(rel, lineOf(text, index), 'html-text', raw, ctxFromTag(tagBefore(text, index)));
  }

  const attrRe = new RegExp('(' + ATTRS.join('|') + ')="([^"]*)"', 'g');
  for (const m of text.matchAll(attrRe)) {
    if (!CYR.test(m[2])) continue;
    push(rel, lineOf(text, m.index), 'html-attr', m[2], m[1] + ' ' + ctxFromTag(tagBefore(text, m.index)));
  }
}

function scanCss(rel) {
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!CYR.test(line)) return;
    const m = /content:\s*'([^']*)'/.exec(line);
    if (!m) return;
    push(rel, i + 1, 'css-content', m[1], '');
  });
}

// --- обход ---
const jsFiles = fs.readdirSync(path.join(ROOT, 'src/js'))
  .filter((f) => f.endsWith('.js'))
  .sort()
  .map((f) => 'src/js/' + f);
jsFiles.push('main.js', 'preload.js');
jsFiles.forEach(scanJs);

scanHtml('src/index.html');
scanCss('src/styles.css');

// --- сводка ---
const uniqMap = new Map();
for (const e of entries) {
  if (!uniqMap.has(e.raw)) uniqMap.set(e.raw, []);
  uniqMap.get(e.raw).push(e.location);
}

const byKind = {};
for (const e of entries) byKind[e.kind] = (byKind[e.kind] || 0) + 1;

const perFile = {};
for (const e of entries) {
  const f = e.location.replace(/:\d+$/, '');
  perFile[f] = (perFile[f] || 0) + 1;
}

const dupes = Array.from(uniqMap.entries())
  .filter(([, locs]) => locs.length > 1)
  .sort((a, b) => b[1].length - a[1].length);

const templates = entries.filter((e) => e.kind === 'js-template' && e.template);
const dataHint = entries.filter((e) => e.dataHint);

for (const entry of entries) entry.bucket = bucketOf(entry);

const buckets = { ui: 0, data: 0, console: 0 };
for (const entry of entries) buckets[entry.bucket]++;
const uniqueUi = new Set(entries.filter((e) => e.bucket === 'ui').map((e) => e.raw));

const out = {
  generatedAt: new Date().toISOString(),
  totals: { occurrences: entries.length, unique: uniqMap.size, byKind, buckets },
  perFile,
  duplicates: dupes.map(([raw, locs]) => ({ raw, count: locs.length, locations: locs.slice(0, 6) })),
  entries,
};

const dir = path.join(ROOT, 'locales');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'inventory.json');
fs.writeFileSync(file, JSON.stringify(out, null, 1), 'utf8');

console.log('вхождений: %d, уникальных: %d', entries.length, uniqMap.size);
console.log('по видам:', JSON.stringify(byKind));
console.log('по назначению: интерфейс %d (уникальных %d), данные %d, консоль %d',
  buckets.ui, uniqueUi.size, buckets.data, buckets.console);
console.log('\nпо файлам:');
Object.entries(perFile).sort((a, b) => b[1] - a[1]).forEach(([f, n]) => console.log('  %s %d', f, n));
console.log('\nдубликатов (уникальных строк, встречающихся больше раза): %d', dupes.length);
console.log('экономия от склейки дублей: %d вхождений', dupes.reduce((s, [, l]) => s + l.length - 1, 0));
console.log('\nтоп-12 повторов:');
dupes.slice(0, 12).forEach(([raw, locs]) => console.log('  %s × %d', JSON.stringify(raw), locs.length));
console.log('\nшаблонов с ${...}: %d', templates.length);
templates.slice(0, 10).forEach((e) => console.log('  %s  %s', e.location, e.raw));
console.log('\nпохоже на данные (name:/docName:): %d', dataHint.length);
dataHint.slice(0, 12).forEach((e) => console.log('  %s  %s', e.location, JSON.stringify(e.raw)));
console.log('\nзаписано: locales/inventory.json');
