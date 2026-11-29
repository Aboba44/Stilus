'use strict';

const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const zlib = require('zlib');
const crypto = require('crypto');
const LOCALE_EN = require('./src/locales/en.js');

const APP_NAME = 'Stilus';
const MAP_EXT = 'wmap';
const APP_ID = 'org.stilus.app';

// Тестовый профиль: не трогает настоящие настройки пользователя.
// Должно стоять до первого app.getPath('userData').
if (process.env.STILUS_USER_DATA) {
  try {
    app.setPath('userData', path.resolve(process.env.STILUS_USER_DATA));
  } catch (err) {
    console.error('Не удалось задать тестовый userData:', err.message);
  }
}

// Переименование Atlas Forge → Stilus (2026-11-27): Electron выводит папку
// настроек из имени приложения, поэтому после смены имени она стала бы пустой.
// Один раз копируем пользовательские данные в новую папку. Старую не трогаем —
// это резерв. Копирование, а не перенос: при сбое ничего не теряется.
if (!process.env.STILUS_USER_DATA) migrateUserData();

function migrateUserData() {
  const appData = process.env.APPDATA || app.getPath('appData');
  const from = path.join(appData, 'Atlas Forge');
  const to = path.join(appData, 'Stilus');
  if (fs.existsSync(to) || !fs.existsSync(from)) return;
  const items = ['assets', 'textures', 'settings.json', 'theme.json', 'appearance.json'];
  try {
    fs.mkdirSync(to, { recursive: true });
    for (const item of items) {
      const src = path.join(from, item);
      if (!fs.existsSync(src)) continue;
      fs.cpSync(src, path.join(to, item), { recursive: true });
    }
    console.log('Данные перенесены из', from, 'в', to);
  } catch (err) {
    console.error('Не удалось перенести данные из прежней папки:', err.message);
  }
}

// Иначе Windows показывает окно без значка в панели задач и путает группы окон.
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

/** @type {BrowserWindow | null} */
let win = null;
let currentMapPath = null;
let hasUnsavedChanges = false;
let allowClose = false;

// ------------------------------------- открытие карты из проводника (.wmap)

/** Путь к карте из аргументов командной строки: так приходит двойной клик. */
function mapArgFrom(argv) {
  for (const arg of argv || []) {
    if (typeof arg === 'string' && /\.wmap$/i.test(arg) && fs.existsSync(arg)) {
      return path.resolve(arg);
    }
  }
  return null;
}

/** Путь, который пришёл до готовности окна: отдадим, когда отрисуется. */
let pendingMapPath = null;

async function openFromShell(file) {
  if (!file) return;
  try {
    const payload = {
      ok: true,
      path: file,
      name: path.basename(file),
      json: await fsp.readFile(file, 'utf8')
    };
    if (!win) {
      pendingMapPath = file;
      return;
    }
    if (win.isMinimized()) win.restore();
    win.focus();
    send('open-file', payload);
  } catch (err) {
    dialog.showMessageBox(win || undefined, {
      type: 'error',
      title: APP_NAME,
      message: t('Не удалось открыть карту'),
      detail: String((err && err.message) || err)
    });
  }
}

// Одно окно на программу: второй двойной клик по карте открывает файл
// в уже запущенном редакторе, а не плодит процессы.
// В dev-режиме (npm start) ограничение не нужно: иначе запущенная установленная
// копия не даст поднять dev-окно — у них одна и та же папка настроек.
const isPrimaryInstance = !app.isPackaged || app.requestSingleInstanceLock();
if (!isPrimaryInstance) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const file = mapArgFrom(argv);
    if (file) {
      openFromShell(file);
    } else if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

function assetsDir() {
  const settings = readSettings();
  return settings.assetsDir || path.join(app.getPath('userData'), 'assets');
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function themePath() {
  return path.join(app.getPath('userData'), 'theme.json');
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Язык интерфейса. Хранится в settings.json (`lang`: 'auto' | 'ru' | 'en'),
 * как и горячие клавиши: это свойство программы, а не карты.
 * `auto` следует языку системы; всё не русское считаем английским.
 */
let uiLang = 'ru';

function detectUiLang() {
  let locale = '';
  try {
    locale = String(app.getLocale() || '');
  } catch {
    locale = '';
  }
  return locale.toLowerCase().indexOf('ru') === 0 ? 'ru' : 'en';
}

function resolveUiLang(value) {
  return value === 'ru' || value === 'en' ? value : detectUiLang();
}

/** Перевод строки меню и диалогов; ключ — русский текст, как в renderer. */
function t(ru) {
  if (uiLang === 'ru') return ru;
  return LOCALE_EN[ru] !== undefined ? LOCALE_EN[ru] : ru;
}

function readTheme() {
  try {
    return JSON.parse(fs.readFileSync(themePath(), 'utf8'));
  } catch {
    return null;
  }
}

function writeTheme(theme) {
  try {
    fs.mkdirSync(path.dirname(themePath()), { recursive: true });
    fs.writeFileSync(themePath(), JSON.stringify(theme), 'utf8');
    return true;
  } catch (err) {
    console.error('Не удалось сохранить тему:', err.message);
    return false;
  }
}

function appearancePath() {
  return path.join(app.getPath('userData'), 'appearance.json');
}

function readAppearance() {
  try {
    return JSON.parse(fs.readFileSync(appearancePath(), 'utf8'));
  } catch {
    return null;
  }
}

function writeAppearance(appearance) {
  try {
    fs.mkdirSync(path.dirname(appearancePath()), { recursive: true });
    fs.writeFileSync(appearancePath(), JSON.stringify(appearance), 'utf8');
    return true;
  } catch (err) {
    console.error('Не удалось сохранить оформление:', err.message);
    return false;
  }
}

// ------------------------------------------------- личная библиотека текстур

function texturesDir() {
  return ensureDir(path.join(app.getPath('userData'), 'textures'));
}

// --------------------------------------------------- личная библиотека шрифтов

function fontsDir() {
  return ensureDir(path.join(app.getPath('userData'), 'fonts'));
}

const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

function fontMime(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.otf') return 'font/otf';
  if (ext === '.woff') return 'font/woff';
  if (ext === '.woff2') return 'font/woff2';
  return 'font/ttf';
}

function listFontFiles() {
  const dir = fontsDir();
  const items = [];
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return items;
  }
  for (const name of names) {
    if (!FONT_EXT.test(name)) continue;
    const full = path.join(dir, name);
    try {
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      items.push({
        file: name,
        name: name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || name,
        size: stat.size
      });
    } catch {
      /* битый файл пропускаем */
    }
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return items;
}

function textureIndexPath() {
  return path.join(texturesDir(), 'index.json');
}

function readTextureIndex() {
  try {
    const list = JSON.parse(fs.readFileSync(textureIndexPath(), 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeTextureIndex(list) {
  try {
    fs.writeFileSync(textureIndexPath(), JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('Не удалось сохранить индекс текстур:', err.message);
  }
}

function textureMime(ext) {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function textureDataUrl(file) {
  const data = fs.readFileSync(file);
  const ext = path.extname(file).slice(1).toLowerCase();
  return `data:${textureMime(ext)};base64,${data.toString('base64')}`;
}

function writeSettings(patch) {
  const next = Object.assign({}, readSettings(), patch);
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch (err) {
    console.error('Не удалось сохранить настройки:', err.message);
  }
  return next;
}

/**
 * Демо-символы в упакованном виде лежат рядом с asar (extraResources),
 * в исходниках — в папке проекта.
 */
function samplesDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'assets-samples')
    : path.join(__dirname, 'assets-samples');
}

/** Демонстрационные символы ставятся один раз, чтобы панель не была пустой. */
function installSamples() {
  const dst = ensureDir(assetsDir());
  const marker = path.join(dst, '.samples-installed');
  if (fs.existsSync(marker)) return;
  try {
    const samples = samplesDir();
    // папка символов может быть указана прямо на демо-набор: копировать в себя нельзя и нечего
    if (!fs.existsSync(samples) || path.resolve(samples) === path.resolve(dst)) return;
    fs.cpSync(samples, dst, { recursive: true, force: false });
    fs.writeFileSync(marker, new Date().toISOString(), 'utf8');
  } catch (err) {
    console.error('Не удалось скопировать демо-символы:', err.message);
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function createWindow() {
  // STILUS_WIN_SIZE=1120x700 пригодится, чтобы проверять вёрстку на минимальном окне
  const custom = /^(\d{3,4})x(\d{3,4})$/.exec(process.env.STILUS_WIN_SIZE || '');
  win = new BrowserWindow({
    width: custom ? Number(custom[1]) : 1500,
    height: custom ? Number(custom[2]) : 950,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#11141a',
    title: APP_NAME,
    // Логотип в панели задач и alt-tab. В собранной версии тот же знак
    // вшит в exe через build/icon.ico (electron-builder).
    icon: path.join(__dirname, 'src', 'assets', 'stilus-icon.png'),
    show: false,
    // Своя шапка вместо системного заголовка и меню: одна строка с файловыми
    // действиями, инструментами и кнопками окна. Меню при этом убрано,
    // горячие клавиши обрабатывает сам интерфейс.
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // в тестовом режиме окно может быть перекрыто: без этого Chromium
      // останавливает requestAnimationFrame и сценарий автотеста зависает
      backgroundThrottling: !process.env.STILUS_SHOT
    }
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => {
    win.show();
    send('window:state-changed', { maximized: win.isMaximized() });
  });

  // Кнопка «развернуть» в шапке должна показывать правильный значок.
  win.on('maximize', () => send('window:state-changed', { maximized: true }));
  win.on('unmaximize', () => send('window:state-changed', { maximized: false }));

  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        event.preventDefault();
        win.webContents.toggleDevTools();
      }
    });
  }

  if (process.env.STILUS_SHOT) {
    // в упакованной сборке папки scripts нет — снимать кадры там и нечего
    const shotScript = path.join(__dirname, 'scripts', 'devshot.js');
    if (fs.existsSync(shotScript)) require(shotScript)({ win, app, fs });
  }

  win.on('close', (event) => {
    if (allowClose || !hasUnsavedChanges) return;
    event.preventDefault();
    // Решение принимает не нативный message box, а окно в оформлении Stilus:
    // рендерер показывает диалог и сам зовёт map:confirm-close, когда можно
    // закрывать. Повторное нажатие на крестик при открытом диалоге ничего
    // не ломает — рендерер игнорирует второй запрос.
    win.webContents.send('menu:action', 'exit-request');
  });

  win.on('closed', () => {
    win = null;
  });
}

function send(action, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(action, payload);
}

function buildMenu() {
  const template = [
    {
      label: t('Файл'),
      submenu: [
        { label: t('Новая карта…'), accelerator: 'CmdOrCtrl+N', click: () => send('menu:action', 'new') },
        { label: t('Открыть…'), accelerator: 'CmdOrCtrl+O', click: () => send('menu:action', 'open') },
        { type: 'separator' },
        { label: t('Сохранить'), accelerator: 'CmdOrCtrl+S', click: () => send('menu:action', 'save') },
        { label: t('Сохранить как…'), accelerator: 'CmdOrCtrl+Shift+S', click: () => send('menu:action', 'save-as') },
        { type: 'separator' },
        { label: t('Экспорт PNG…'), accelerator: 'CmdOrCtrl+E', click: () => send('menu:action', 'export') },
        { type: 'separator' },
        { label: t('Папка ассетов'), click: () => shell.openPath(ensureDir(assetsDir())) },
        { type: 'separator' },
        { label: t('Выход'), role: 'quit' }
      ]
    },
    {
      label: t('Правка'),
      submenu: [
        { label: t('Отменить'), accelerator: 'CmdOrCtrl+Z', click: () => send('menu:action', 'undo') },
        { label: t('Повторить'), accelerator: 'CmdOrCtrl+Y', click: () => send('menu:action', 'redo') }
      ]
    },
    {
      label: t('Вид'),
      submenu: [
        { label: t('Приблизить'), accelerator: 'CmdOrCtrl+=', click: () => send('menu:action', 'zoom-in') },
        { label: t('Отдалить'), accelerator: 'CmdOrCtrl+-', click: () => send('menu:action', 'zoom-out') },
        { label: t('Вписать карту'), accelerator: 'CmdOrCtrl+0', click: () => send('menu:action', 'zoom-fit') },
        { type: 'separator' },
        { label: t('Сетка'), accelerator: 'CmdOrCtrl+G', click: () => send('menu:action', 'toggle-grid') },
        { type: 'separator' },
        { label: t('Оформление…'), accelerator: 'CmdOrCtrl+,', click: () => send('menu:action', 'open-customize') },
        { type: 'separator' },
        { label: t('Инструменты разработчика'), accelerator: 'F12', role: 'toggleDevTools' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- IPC: файлы

function pickFilters() {
  return [{ name: t('Карта Stilus'), extensions: [MAP_EXT] }];
}

/**
 * Тестовый режим (STILUS_TEST_DIR): диалоги заменяются фиксированными путями,
 * чтобы проверять сохранение/открытие/экспорт без участия человека.
 */
function fixedPath(name) {
  const dir = process.env.STILUS_TEST_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}

ipcMain.handle('map:save', async (_e, payload) => {
  // payload: { json: string, saveAs: boolean }
  let target = currentMapPath;
  if (!target || payload.saveAs) {
    const fixed = fixedPath(`map.${MAP_EXT}`);
    if (fixed) {
      target = fixed;
    } else {
      const res = await dialog.showSaveDialog(win, {
        title: t('Сохранить карту'),
        defaultPath: target || path.join(app.getPath('documents'), `Map.${MAP_EXT}`),
        filters: pickFilters()
      });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      target = res.filePath;
    }
  }
  await fsp.writeFile(target, payload.json, 'utf8');
  currentMapPath = target;
  hasUnsavedChanges = false;
  return { ok: true, path: target, name: path.basename(target) };
});

ipcMain.handle('map:open', async () => {
  const fixed = fixedPath(`map.${MAP_EXT}`);
  let file;
  if (fixed && fs.existsSync(fixed)) {
    file = fixed;
  } else {
    const res = await dialog.showOpenDialog(win, {
      title: t('Открыть карту'),
      filters: pickFilters(),
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    file = res.filePaths[0];
  }
  const raw = await fsp.readFile(file, 'utf8');
  currentMapPath = file;
  hasUnsavedChanges = false;
  return { ok: true, path: file, name: path.basename(file), json: raw };
});

ipcMain.handle('map:mark-dirty', (_e, dirty) => {
  hasUnsavedChanges = Boolean(dirty);
  return true;
});

// Файл открыли двойным кликом: читаем, но текущим путём ещё не делаем —
// решение за окном (пользователь может отказаться от потери изменений).
ipcMain.handle('map:open-path', async (_e, file) => {
  if (typeof file !== 'string' || !/\.wmap$/i.test(file)) return { ok: false };
  try {
    return { ok: true, path: file, name: path.basename(file), json: await fsp.readFile(file, 'utf8') };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('map:adopt', (_e, file) => {
  if (typeof file === 'string' && file) {
    currentMapPath = file;
    hasUnsavedChanges = false;
  }
  return true;
});

ipcMain.handle('map:current-path', () => currentMapPath);

ipcMain.handle('app:memory', () => {
  const metrics = app.getAppMetrics();
  let workingSetKB = 0;
  let privateKB = 0;
  for (const m of metrics) {
    workingSetKB += m.memory ? m.memory.workingSetSize : 0;
    privateKB += m.memory ? m.memory.privateBytes : 0;
  }
  return {
    workingSetMB: Math.round(workingSetKB / 1024),
    privateMB: Math.round(privateKB / 1024),
    processes: metrics.length
  };
});

ipcMain.handle('map:confirm-close', () => {
  allowClose = true;
  if (win) win.close();
  return true;
});

// ------------------------------------------------- кнопки окна в шапке
// Закрытие идёт через win.close(), чтобы сработал тот же перехват
// с вопросом о несохранённой карте, что и у системного крестика.

ipcMain.handle('window:control', (_e, action) => {
  if (!win) return false;
  if (action === 'minimize') win.minimize();
  else if (action === 'maximize') {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  } else if (action === 'close') {
    win.close();
  }
  return true;
});

ipcMain.handle('window:state', () => ({
  maximized: !!(win && win.isMaximized())
}));

// ------------------------------------------------------- IPC: сжатие маски

ipcMain.handle('codec:deflate', (_e, uint8) => {
  const buf = Buffer.from(uint8.buffer, uint8.byteOffset, uint8.byteLength);
  return zlib.deflateRawSync(buf, { level: 6 }).toString('base64');
});

ipcMain.handle('codec:inflate', (_e, base64) => {
  const out = zlib.inflateRawSync(Buffer.from(base64, 'base64'));
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
});

// --------------------------------------------------------------- IPC: PNG

ipcMain.handle('png:export', async (_e, payload) => {
  const fixed = fixedPath('export.png');
  let target;
  if (fixed) {
    target = fixed;
  } else {
    const res = await dialog.showSaveDialog(win, {
      title: t('Экспорт карты в PNG'),
      defaultPath: path.join(app.getPath('pictures'), payload.defaultName || 'Map.png'),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath;
  }
  // PNG приходит байтами: так не приходится гонять через IPC строку base64,
  // которая на 24 Мп занимает на треть больше самой картинки. Старый путь
  // с dataUrl оставлен для совместимости.
  if (payload && payload.bytes) {
    await fsp.writeFile(target, Buffer.from(payload.bytes));
    return { ok: true, path: target };
  }
  const base64 = String(payload.dataUrl).replace(/^data:image\/png;base64,/, '');
  await fsp.writeFile(target, Buffer.from(base64, 'base64'));
  return { ok: true, path: target };
});

// -------------------------------------------------------------- IPC: ассеты

async function walkImages(dir, baseDir, depth = 0, acc = []) {
  if (depth > 4) return acc;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkImages(full, baseDir, depth + 1, acc);
    } else if (/\.(png|jpe?g|webp|svg)$/i.test(entry.name)) {
      acc.push({
        name: path.basename(entry.name, path.extname(entry.name)),
        file: full,
        rel: path.relative(baseDir, full).split(path.sep).join('/'),
        group: path.relative(baseDir, path.dirname(full)).split(path.sep).join('/')
      });
    }
  }
  return acc;
}

ipcMain.handle('assets:list', async () => {
  const dir = ensureDir(assetsDir());
  const items = await walkImages(dir, dir);
  return { dir, items };
});

ipcMain.handle('assets:reveal', async () => {
  const dir = ensureDir(assetsDir());
  await shell.openPath(dir);
  return dir;
});

ipcMain.handle('assets:choose', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: t('Папка с символами карты'),
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  writeSettings({ assetsDir: res.filePaths[0] });
  return { ok: true, dir: res.filePaths[0] };
});

ipcMain.handle('assets:read', async (_e, file) => {
  const dir = path.resolve(assetsDir());
  const full = path.resolve(file);
  if (!full.startsWith(dir)) return { ok: false, error: t('Файл вне папки ассетов') };
  const data = await fsp.readFile(full);
  const ext = path.extname(full).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return { ok: true, dataUrl: `data:${mime};base64,${data.toString('base64')}` };
});

// ---------------------------------------------------- IPC: текстура оформления

ipcMain.handle('texture:choose', async () => {
  // В тестовом режиме диалог заменяется файлом texture.png — как и карты.
  const fixed = fixedPath('texture.png');
  let file;
  if (fixed && fs.existsSync(fixed)) {
    file = fixed;
  } else {
    const res = await dialog.showOpenDialog(win, {
      title: t('Текстура для карты или интерфейса'),
      filters: [{ name: t('Изображения'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    file = res.filePaths[0];
  }
  try {
    const stat = await fsp.stat(file);
    if (stat.size > 20 * 1024 * 1024) {
      return { ok: false, error: t('Файл больше 20 МБ — выберите текстуру поменьше') };
    }
    const data = await fsp.readFile(file);
    const ext = path.extname(file).slice(1).toLowerCase();
    const mime = ext === 'png' ? 'image/png'
      : ext === 'webp' ? 'image/webp'
        : ext === 'bmp' ? 'image/bmp'
          : 'image/jpeg';
    return {
      ok: true,
      name: path.basename(file),
      dataUrl: `data:${mime};base64,${data.toString('base64')}`
    };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

// ------------------------------------------------------- IPC: тема интерфейса

ipcMain.handle('theme:get', () => readTheme());

ipcMain.handle('theme:set', (_e, theme) => {
  if (!theme || typeof theme !== 'object') return false;
  let json;
  try {
    json = JSON.stringify(theme);
  } catch {
    return false;
  }
  if (json.length > 4_000_000) return false;
  return writeTheme(theme);
});

// ---------------------------------------------------- IPC: библиотека текстур

ipcMain.handle('textures:list', () => {
  const dir = texturesDir();
  const indexed = readTextureIndex();
  const items = [];
  for (const item of indexed) {
    if (!item || typeof item.id !== 'string' || typeof item.file !== 'string') continue;
    const full = path.join(dir, path.basename(item.file));
    if (!fs.existsSync(full)) continue;
    try {
      items.push({
        id: item.id,
        name: String(item.name || t('Текстура')),
        file: path.basename(item.file),
        width: Number(item.width) || 512,
        height: Number(item.height) || 512,
        addedAt: item.addedAt || null,
        dataUrl: textureDataUrl(full)
      });
    } catch {
      /* битый файл пропускаем */
    }
  }
  if (items.length !== indexed.length) {
    writeTextureIndex(items.map(({ dataUrl, ...rest }) => rest));
  }
  return { dir, items };
});

ipcMain.handle('textures:save', (_e, payload) => {
  if (!payload || typeof payload.dataUrl !== 'string') return { ok: false, error: t('Нет текстуры') };
  const match = /^data:image\/(png|jpe?g|webp);base64,([a-z0-9+/=\s]+)$/i.exec(payload.dataUrl);
  if (!match) return { ok: false, error: t('Неподдерживаемый формат') };
  let buf;
  try {
    buf = Buffer.from(match[2], 'base64');
  } catch {
    return { ok: false, error: t('Не удалось прочитать текстуру') };
  }
  if (!buf.length || buf.length > 4 * 1024 * 1024) {
    return { ok: false, error: t('Текстура пустая или больше 4 МБ') };
  }

  const id = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
  const dir = texturesDir();
  const index = readTextureIndex();
  const existing = index.find((item) => item && item.id === id);
  if (existing) {
    const full = path.join(dir, path.basename(existing.file));
    if (fs.existsSync(full)) {
      return {
        ok: true,
        duplicate: true,
        item: {
          id,
          name: String(existing.name || t('Текстура')),
          width: Number(existing.width) || 512,
          height: Number(existing.height) || 512,
          addedAt: existing.addedAt || null,
          dataUrl: textureDataUrl(full)
        }
      };
    }
  }

  const ext = match[1].toLowerCase() === 'png' ? 'png'
    : match[1].toLowerCase() === 'webp' ? 'webp' : 'jpg';
  const file = `${id}.${ext}`;
  const name = String(payload.name || t('Текстура'))
    .replace(/[\\/:*?"<>|]/g, ' ')
    .trim()
    .slice(0, 80) || t('Текстура');
  try {
    fs.writeFileSync(path.join(dir, file), buf);
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
  const item = {
    id,
    name,
    file,
    width: Number(payload.width) || 512,
    height: Number(payload.height) || 512,
    addedAt: new Date().toISOString()
  };
  const next = [item].concat(index.filter((it) => it && it.id !== id));
  writeTextureIndex(next);
  return { ok: true, duplicate: false, item: { ...item, dataUrl: payload.dataUrl } };
});

ipcMain.handle('textures:delete', (_e, id) => {
  if (typeof id !== 'string') return { ok: false };
  const dir = texturesDir();
  const index = readTextureIndex();
  const item = index.find((it) => it && it.id === id);
  if (item && item.file) {
    try {
      fs.unlinkSync(path.join(dir, path.basename(item.file)));
    } catch {
      /* файла уже нет */
    }
  }
  writeTextureIndex(index.filter((it) => !it || it.id !== id));
  return { ok: true };
});

ipcMain.handle('textures:reveal', async () => {
  const dir = texturesDir();
  await shell.openPath(dir);
  return dir;
});

// ------------------------------------------------- IPC: библиотека шрифтов

ipcMain.handle('fonts:list', () => ({ dir: fontsDir(), items: listFontFiles() }));

ipcMain.handle('fonts:read', (_e, file) => {
  if (typeof file !== 'string' || !FONT_EXT.test(file)) return { ok: false };
  const clean = path.basename(file);
  const full = path.join(fontsDir(), clean);
  if (!fs.existsSync(full)) return { ok: false };
  try {
    const stat = fs.statSync(full);
    if (!stat.isFile() || stat.size > 24 * 1024 * 1024) return { ok: false };
    const base64 = fs.readFileSync(full).toString('base64');
    return { ok: true, dataUrl: `data:${fontMime(clean)};base64,${base64}` };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('fonts:add', async () => {
  let files = [];
  // тестовый режим: вместо диалога берём заранее положенный файл
  for (const name of ['font.ttf', 'font.otf', 'font.woff2', 'font.woff']) {
    const fixed = fixedPath(name);
    if (fixed && fs.existsSync(fixed)) files.push(fixed);
  }
  if (!files.length) {
    const parent = BrowserWindow.getFocusedWindow() || win;
    const options = {
      title: t('Добавить шрифты'),
      defaultPath: path.join(app.getPath('downloads') || app.getPath('documents')),
      filters: [{ name: t('Шрифты'), extensions: ['ttf', 'otf', 'woff', 'woff2'] }],
      properties: ['openFile', 'multiSelections']
    };
    const res = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    files = res.filePaths;
  }

  const dir = fontsDir();
  const added = [];
  const errors = [];
  for (const src of files) {
    const base = path.basename(src).replace(/[\\/:*?"<>|]/g, ' ').trim();
    if (!FONT_EXT.test(base)) {
      errors.push(`${path.basename(src)} — ${t('не шрифт')}`);
      continue;
    }
    let target = base;
    let n = 2;
    while (fs.existsSync(path.join(dir, target))) {
      const ext = path.extname(base);
      target = `${base.slice(0, -ext.length)}-${n++}${ext}`;
    }
    try {
      const stat = fs.statSync(src);
      if (!stat.isFile() || stat.size > 24 * 1024 * 1024) {
        errors.push(`${base} — ${t('слишком большой или не файл')}`);
        continue;
      }
      fs.copyFileSync(src, path.join(dir, target));
      added.push(target);
    } catch (err) {
      errors.push(`${base}: ${(err && err.message) || err}`);
    }
  }
  return { ok: added.length > 0, added, errors, items: listFontFiles() };
});

ipcMain.handle('fonts:delete', (_e, file) => {
  if (typeof file !== 'string' || !FONT_EXT.test(file)) return { ok: false };
  const full = path.join(fontsDir(), path.basename(file));
  try {
    if (fs.existsSync(full)) fs.unlinkSync(full);
    return { ok: true, items: listFontFiles() };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('fonts:reveal', async () => {
  const dir = fontsDir();
  await shell.openPath(dir);
  return dir;
});

// ------------------------------------------- IPC: последнее оформление карты

ipcMain.handle('appearance:get', () => readAppearance());

ipcMain.handle('appearance:set', (_e, appearance) => {
  if (!appearance || typeof appearance !== 'object') return false;
  let json;
  try {
    json = JSON.stringify(appearance);
  } catch {
    return false;
  }
  if (json.length > 8_000_000) return false;
  return writeAppearance(appearance);
});

// -------------------------------------------------------------- настройки

ipcMain.handle('settings:favorites', () => {
  const favorites = readSettings().favorites;
  return Array.isArray(favorites) ? favorites : [];
});

ipcMain.handle('settings:favorites:set', (_e, list) => {
  const clean = Array.isArray(list)
    ? Array.from(new Set(list.filter((x) => typeof x === 'string' && x.length < 400))).slice(0, 2000)
    : [];
  writeSettings({ favorites: clean });
  return clean;
});

// Последние настройки «Новой карты»: лист, тип мира, слои. Держим их рядом
// с избранным — это такая же память интерфейса, а не данные карты.
ipcMain.handle('settings:newmap', () => {
  const saved = readSettings().newMap;
  return saved && typeof saved === 'object' ? saved : null;
});

ipcMain.handle('settings:newmap:set', (_e, options) => {
  if (!options || typeof options !== 'object') return false;
  try {
    const json = JSON.stringify(options);
    // защита от случайно раздутого файла настроек
    if (json.length > 4000) return false;
    writeSettings({ newMap: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить настройки новой карты:', err.message);
    return false;
  }
});

// Привязки горячих клавиш: настройка программы, а не карты. Храним только
// отличия от значений по умолчанию (это решает renderer), поэтому файл маленький.
ipcMain.handle('settings:hotkeys', () => {
  const saved = readSettings().hotkeys;
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
});

ipcMain.handle('settings:hotkeys:set', (_e, map) => {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return false;
  try {
    const json = JSON.stringify(map);
    if (json.length > 20000) return false;
    writeSettings({ hotkeys: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить горячие клавиши:', err.message);
    return false;
  }
});

// Язык интерфейса: 'auto' | 'ru' | 'en'. Смена сразу перестраивает меню (macOS;
// на Windows меню нет, подписи в окне меняет renderer сам).
ipcMain.handle('settings:lang', () => {
  const saved = readSettings().lang;
  return saved === 'ru' || saved === 'en' ? saved : 'auto';
});

ipcMain.handle('settings:lang:set', (_e, value) => {
  const next = value === 'ru' || value === 'en' ? value : 'auto';
  writeSettings({ lang: next });
  uiLang = resolveUiLang(next);
  if (process.platform === 'darwin') buildMenu();
  return next;
});

// ---------------------------------------------------------------- lifecycle

app.whenReady().then(() => {
  // вторичный экземпляр уже попросил quit — окно ему не нужно
  if (!isPrimaryInstance) return;
  // На Windows меню убрано: его команды живут в шапке и в горячих клавишах.
  // На macOS меню обязательно — там в нём живут стандартные роли приложения.
  uiLang = resolveUiLang(readSettings().lang);
  if (process.platform === 'darwin') buildMenu();
  else Menu.setApplicationMenu(null);
  installSamples();
  createWindow();
  ensureDir(assetsDir());

  // карту запустили двойным кликом — открываем после того, как окно отрисовалось
  const initial = mapArgFrom(process.argv) || pendingMapPath;
  pendingMapPath = null;
  if (initial) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => openFromShell(initial), 300);
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
