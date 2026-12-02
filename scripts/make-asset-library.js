'use strict';

/**
 * Синтетическая библиотека символов для замеров и UI-тестов.
 *
 * Копирует только демо-символы проекта (`assets-samples`), ничего чужого.
 * Кладёт их в `shots/assetlib/lib` (папка `shots/` в .gitignore) и пишет
 * тестовый `settings.json` с этой папкой.
 *
 *   node scripts/make-asset-library.js 1000
 *   node scripts/make-asset-library.js 5000 --out shots/assetlib-big
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const samples = path.join(root, 'assets-samples');
const args = process.argv.slice(2);
const count = Math.max(1, Math.min(50000, Number(args[0]) || 1000));
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'shots/assetlib';
const out = path.resolve(root, outArg);
const lib = path.join(out, 'lib');
const userdata = path.join(out, 'userdata');

if (out === root || !out.startsWith(root + path.sep)) {
  console.error('Папка должна быть внутри проекта:', out);
  process.exit(1);
}

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (/\.(png|jpe?g|webp|svg)$/i.test(entry.name)) acc.push(full);
  }
  return acc;
}

const files = walk(samples);
if (!files.length) {
  console.error('В assets-samples нет картинок.');
  process.exit(1);
}

fs.rmSync(lib, { recursive: true, force: true });
fs.mkdirSync(lib, { recursive: true });
fs.mkdirSync(userdata, { recursive: true });

const groups = Math.max(1, Math.min(200, Math.round(count / 40) || 1));
const perGroup = Math.ceil(count / groups);
let made = 0;
for (let g = 1; g <= groups && made < count; g++) {
  const group = `group-${String(g).padStart(2, '0')}`;
  const dir = path.join(lib, group);
  fs.mkdirSync(dir, { recursive: true });
  // Метаданные набора: проверяем, что библиотека их читает и не путает группы.
  const pack = {
    name: `Synthetic set ${String(g).padStart(2, '0')}`,
    radius: 100 + (g % 5) * 10,
    offset_x: 0,
    offset_y: -(g % 4) * 5,
    draw_mode: g % 3 === 0 ? 'custom_colors' : 'normal'
  };
  fs.writeFileSync(path.join(dir, '.wonderdraft_symbols'), JSON.stringify(pack, null, 2), 'utf8');
  for (let i = 1; i <= perGroup && made < count; i++) {
    const src = files[(g + i) % files.length];
    const ext = path.extname(src).toLowerCase();
    const name = `sprite-${String(g).padStart(2, '0')}-${String(i).padStart(3, '0')}${ext}`;
    fs.copyFileSync(src, path.join(dir, name));
    made++;
  }
}

const settings = { assetsDir: lib, lang: 'ru' };
fs.writeFileSync(path.join(userdata, 'settings.json'), JSON.stringify(settings, null, 2), 'utf8');

const bytes = fs.readdirSync(lib, { recursive: true })
  .map((rel) => path.join(lib, rel))
  .filter((full) => {
    try { return fs.statSync(full).isFile(); } catch { return false; }
  })
  .reduce((sum, full) => sum + fs.statSync(full).size, 0);

console.log(JSON.stringify({
  made,
  groups,
  lib,
  userdata,
  mb: Math.round(bytes / 1048576 * 10) / 10
}, null, 2));
