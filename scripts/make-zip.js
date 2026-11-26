'use strict';

/**
 * Упаковка готовой сборки в zip для раздачи.
 *
 * Берёт dist/win-unpacked (его делает `npm run dist:dir`) и кладёт рядом
 * dist/Atlas-Forge-<версия>-win64.zip. Внутри — папка приложения целиком:
 * распаковал, запустил Atlas Forge.exe.
 *
 * Сначала пробуем tar.exe из Windows 10 (быстрее и без лишних зависимостей),
 * если его нет — PowerShell Compress-Archive.
 *
 * Запуск: node scripts/make-zip.js
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const appDir = path.join(root, 'dist', 'win-unpacked');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const exe = path.join(appDir, `${pkg.productName}.exe`);

if (!fs.existsSync(exe)) {
  console.error(`Нет ${path.relative(root, appDir)}\\${pkg.productName}.exe. Сначала: npm run dist:dir`);
  process.exit(1);
}

const out = path.join(root, 'dist', `Atlas-Forge-${pkg.version}-win64.zip`);
fs.rmSync(out, { force: true });

let ok = false;
const tar = spawnSync('tar.exe', ['-a', '-c', '-f', out, '-C', appDir, '.'], { stdio: 'inherit' });
ok = tar.status === 0 && fs.existsSync(out);

if (!ok) {
  console.log('tar.exe не справился, пробую Compress-Archive…');
  const ps =
    `Compress-Archive -Path '${appDir}\\*' -DestinationPath '${out}' -CompressionLevel Optimal -Force`;
  const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'inherit' });
  ok = res.status === 0 && fs.existsSync(out);
}

if (!ok) {
  console.error('Не удалось собрать zip.');
  process.exit(1);
}

console.log(`готово: ${path.relative(root, out)} — ${Math.round(fs.statSync(out).size / 1048576)} МБ`);
