'use strict';

/**
 * Stilus — карта кода.
 *
 * Печатает docs/CODE-MAP.md: разделы и функции каждого файла src/js с номерами
 * строк. Нужна агенту и человеку, чтобы не читать 6 000 строк целиком ради
 * одной правки: сначала карта, потом `grep -n` и чтение узкого диапазона.
 *
 * Запуск: `npm run code-map` или `node scripts/code-map.js`.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'src', 'js');
const outFile = path.join(root, 'docs', 'CODE-MAP.md');

// «// ---- редактор плит ----» и «// ------ плиты» — оба варианта разделов
const SECTION_RE = /^\s*\/\/\s*-{3,}/;
const FUNC_RE = /^\s{0,6}(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/;
const MAX_FUNCS = 14;

function sectionTitle(line) {
  return line
    .replace(/^\s*\/\/\s*/, '')
    .replace(/-{3,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scan(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');

  const sections = [];
  const funcs = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SECTION_RE.test(line)) {
      // два подряд идущих комментария — один раздел, а не два по две строки
      const prev = sections[sections.length - 1];
      if (prev && i + 1 - prev.line <= 2) {
        const extra = sectionTitle(line);
        if (extra && !prev.title.includes(extra)) prev.title += ' ' + extra;
      } else {
        sections.push({ line: i + 1, title: sectionTitle(line) || 'без названия' });
      }
    } else if (FUNC_RE.test(line)) {
      funcs.push({ line: i + 1, name: FUNC_RE.exec(line)[1] });
    }
  }

  // функция относится к ближайшему разделу выше; до первого раздела — «начало файла»
  let cursor = -1;
  const bySection = sections.map((s) => ({ ...s, funcs: [] }));
  const head = [];
  for (const f of funcs) {
    while (cursor + 1 < sections.length && sections[cursor + 1].line < f.line) cursor++;
    if (cursor < 0) head.push(f);
    else bySection[cursor].funcs.push(f);
  }

  const blocks = [];
  if (head.length) {
    blocks.push({
      start: 1,
      end: sections.length ? sections[0].line - 1 : lines.length,
      title: 'начало файла',
      funcs: head,
    });
  }
  bySection.forEach((s, i) => {
    const end = i + 1 < sections.length ? sections[i + 1].line - 1 : lines.length;
    blocks.push({ start: s.line, end, title: s.title, funcs: s.funcs });
  });

  return {
    name: path.basename(file),
    lines: lines.length,
    chars: text.length,
    tokens: Math.round(text.length / 3.6),
    blocks,
  };
}

function funcList(funcs) {
  if (!funcs.length) return '';
  const shown = funcs.slice(0, MAX_FUNCS).map((f) => `\`${f.name}\`:${f.line}`);
  const rest = funcs.length - shown.length;
  return shown.join(', ') + (rest > 0 ? ` … ещё ${rest}` : '');
}

function render(files) {
  const out = [];
  out.push('# Карта кода Stilus');
  out.push('');
  out.push('> Сгенерировано `npm run code-map` (`scripts/code-map.js`); руками не править.');
  out.push('> Номера строк действительны на момент генерации — после крупных правок перегенерировать.');
  out.push('');
  out.push('**Как пользоваться:** найти нужный раздел → `grep -n "имя" файл` → читать диапазон');
  out.push('через `offset`/`limit`. Файл целиком не читать: это десятки тысяч токенов.');
  out.push('');

  out.push('| Файл | Строк | Символов | ≈токенов целиком |');
  out.push('|---|---|---|---|');
  for (const f of files) {
    out.push(`| \`${f.name}\` | ${f.lines} | ${f.chars} | ~${f.tokens} |`);
  }
  out.push('');

  for (const f of files) {
    out.push(`## ${f.name} — ${f.lines} строк`);
    out.push('');
    for (const b of f.blocks) {
      const range = b.end ? `${b.start}–${b.end}` : `${b.start}–`;
      const size = b.end ? b.end - b.start + 1 : '?';
      const title = b.title === 'начало файла' ? 'начало файла' : `**${b.title}**`;
      const funcs = funcList(b.funcs);
      out.push(`- ${range} (${size} стр.) ${title}${funcs ? ' — ' + funcs : ''}`);
    }
    out.push('');
  }

  return out.join('\n');
}

const files = fs
  .readdirSync(srcDir)
  .filter((n) => n.endsWith('.js'))
  .map((n) => scan(path.join(srcDir, n)))
  .sort((a, b) => b.lines - a.lines);

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, render(files).trimEnd() + '\n', 'utf8');

const total = files.reduce((a, f) => a + f.lines, 0);
console.log(`docs/CODE-MAP.md: ${files.length} файлов, ${total} строк`);
for (const f of files) console.log(`  ${String(f.lines).padStart(5)} стр.  ${f.name}`);
