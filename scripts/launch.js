'use strict';

/**
 * Запуск Stilus.
 *
 * Два обходных пути, без которых приложение не стартует на этой машине:
 *  1. ELECTRON_RUN_AS_NODE — если переменная унаследована от редактора,
 *     Electron запускается как обычный Node и падает на ipcMain.
 *  2. Кириллица в пути проекта — Electron/Chromium падает с 0xC0000005,
 *     если exe лежит в пути с не-ASCII символами, поэтому runtime копируется
 *     в %LOCALAPPDATA%\Stilus\runtime.
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const root = path.resolve(__dirname, '..');
const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;

const srcDist = path.join(root, 'node_modules', 'electron', 'dist');

if (!fs.existsSync(srcDist)) {
  console.error('Electron не установлен. Выполните в папке проекта: npm install');
  process.exit(1);
}

const isAscii = (p) => /^[\x20-\x7E]*$/.test(p);

function runtimeDir() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const dir = path.join(base, 'Stilus', 'runtime');
  const old = path.join(base, 'AtlasForge', 'runtime');
  // Переименование Atlas Forge → Stilus: старый движок не копируем заново
  // (200 МБ), а переносим на новое место.
  if (!fs.existsSync(dir) && fs.existsSync(old)) {
    try {
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      fs.renameSync(old, dir);
      console.log('Движок перенесён в ' + dir);
    } catch (err) {
      console.warn('Не удалось перенести старый движок: ' + err.message);
    }
  } else if (fs.existsSync(dir) && fs.existsSync(old)) {
    // Перенос не удался (папку держала запущенная старая сборка) и движок
    // скопировался заново — убираем дубль на 200 МБ. Сначала переименовываем:
    // если старая сборка всё ещё работает, переименование не пройдёт и мы
    // ничего не тронем. Удаляем только после удачного переименования.
    const trash = old + '-old';
    try {
      fs.rmSync(trash, { recursive: true, force: true });
      fs.renameSync(old, trash);
      fs.rmSync(trash, { recursive: true, force: true });
      console.log('Убран прежний движок в ' + old);
    } catch (err) {
      console.warn('Прежний движок занят, оставлен: ' + err.message);
    }
  }
  return dir;
}

function ensureRuntime() {
  const dst = runtimeDir();
  const marker = path.join(dst, 'electron.exe');
  const version = fs.readFileSync(path.join(srcDist, 'version'), 'utf8').trim();
  const stamp = path.join(dst, '.version');
  if (fs.existsSync(marker) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === version) {
    return path.join(dst, 'electron.exe');
  }
  if (isAscii(dst)) {
    console.log('Первый запуск: копирую движок в ' + dst + ' (около 200 МБ, один раз)…');
    fs.mkdirSync(dst, { recursive: true });
    fs.cpSync(srcDist, dst, { recursive: true, force: true });
    fs.writeFileSync(stamp, version, 'utf8');
    return path.join(dst, 'electron.exe');
  }
  return null;
}

let exe;
if (process.platform === 'win32') {
  exe = isAscii(srcDist) ? path.join(srcDist, 'electron.exe') : ensureRuntime();
  if (!exe && fs.existsSync(srcDist)) exe = path.join(srcDist, 'electron.exe');
} else {
  exe = path.join(root, 'node_modules', '.bin', 'electron');
}

if (!exe || !fs.existsSync(exe)) {
  console.error('Не найден исполняемый файл Electron.');
  process.exit(1);
}

const args = [root, '--no-sandbox'].concat(process.argv.slice(2));
const child = spawn(exe, args, { cwd: root, env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code == null ? 0 : code));
