'use strict';

/**
 * Сборка установщика Atlas Forge.
 *
 * NSIS на этой машине не работает (AGENTS.md §14), поэтому установщик — свой,
 * маленький C#-exe: scripts/installer/Setup.cs. Компилируется csc.exe из
 * .NET Framework, который есть в Windows 10/11 из коробки.
 *
 * Что получается:
 *   dist/Atlas-Forge-<версия>-setup/Atlas-Forge-Setup.exe   — установщик
 *   dist/Atlas-Forge-<версия>-setup/app/…                   — сама программа
 *   dist/Atlas-Forge-<версия>-setup.zip                      — это всё архивом
 *
 * Запуск: node scripts/make-installer.js  (после npm run dist:dir)
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const appDir = path.join(root, 'dist', 'win-unpacked');
const pkgDir = path.join(root, 'dist', `Atlas-Forge-${pkg.version}-setup`);

const cscCandidates = [
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
];
const csc = cscCandidates.find((p) => fs.existsSync(p));
if (!csc) {
  console.error('Не найден csc.exe (.NET Framework 4). Установщик не собрать.');
  process.exit(1);
}

if (!fs.existsSync(path.join(appDir, `${pkg.productName}.exe`))) {
  console.error('Нет dist/win-unpacked. Сначала: npm run dist:dir');
  process.exit(1);
}

console.log('1/3 готовлю папку установки…');
fs.rmSync(pkgDir, { recursive: true, force: true });
fs.mkdirSync(pkgDir, { recursive: true });
fs.cpSync(appDir, path.join(pkgDir, 'app'), { recursive: true });

const buildInfo = path.join(root, 'scripts', 'installer', 'BuildInfo.g.cs');
fs.writeFileSync(
  buildInfo,
  '// файл создаётся scripts/make-installer.js, руками не править\n' +
    'internal static class BuildInfo { public const string Version = "' + pkg.version + '"; }\n',
  'utf8'
);

console.log('2/3 компилирую установщик…');
const setupPath = path.join(pkgDir, 'Atlas-Forge-Setup.exe');
const res = spawnSync(csc, [
  '/nologo',
  '/target:winexe',
  '/platform:anycpu',
  '/optimize+',
  '/win32icon:' + path.join(root, 'build', 'icon.ico'),
  '/out:' + setupPath,
  path.join(root, 'scripts', 'installer', 'Setup.cs'),
  buildInfo
], { stdio: 'inherit' });
if (res.status !== 0 || !fs.existsSync(setupPath)) {
  console.error('csc не собрал установщик.');
  process.exit(1);
}

console.log('3/3 упаковываю в zip…');
const zip = path.join(root, 'dist', `Atlas-Forge-${pkg.version}-setup.zip`);
fs.rmSync(zip, { force: true });
let ok = spawnSync('tar.exe', ['-a', '-c', '-f', zip, '-C', pkgDir, '.'], { stdio: 'inherit' }).status === 0;
if (!ok) {
  const ps = `Compress-Archive -Path '${pkgDir}\\*' -DestinationPath '${zip}' -CompressionLevel Optimal -Force`;
  ok = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'inherit' }).status === 0;
}
if (!ok || !fs.existsSync(zip)) {
  console.error('Не удалось собрать zip установщика.');
  process.exit(1);
}

const mb = (p) => Math.round(fs.statSync(p).size / 1048576);
console.log(`готово: ${path.relative(root, setupPath)} — ${mb(setupPath)} МБ`);
console.log(`готово: ${path.relative(root, zip)} — ${mb(zip)} МБ`);
