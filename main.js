'use strict';

const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const zlib = require('zlib');

const APP_NAME = 'Atlas Forge';
const MAP_EXT = 'wmap';
const APP_ID = 'org.atlasforge.app';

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
      message: 'Не удалось открыть карту',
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

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch {
    return {};
  }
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
  // ATLAS_WIN_SIZE=1120x700 пригодится, чтобы проверять вёрстку на минимальном окне
  const custom = /^(\d{3,4})x(\d{3,4})$/.exec(process.env.ATLAS_WIN_SIZE || '');
  win = new BrowserWindow({
    width: custom ? Number(custom[1]) : 1500,
    height: custom ? Number(custom[2]) : 950,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#11141a',
    title: APP_NAME,
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // в тестовом режиме окно может быть перекрыто: без этого Chromium
      // останавливает requestAnimationFrame и сценарий автотеста зависает
      backgroundThrottling: !process.env.ATLAS_SHOT
    }
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());

  if (process.env.ATLAS_SHOT) {
    // в упакованной сборке папки scripts нет — снимать кадры там и нечего
    const shotScript = path.join(__dirname, 'scripts', 'devshot.js');
    if (fs.existsSync(shotScript)) require(shotScript)({ win, app, fs });
  }

  win.on('close', (event) => {
    if (allowClose || !hasUnsavedChanges) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Сохранить', 'Не сохранять', 'Отмена'],
      defaultId: 0,
      cancelId: 2,
      title: 'Несохранённые изменения',
      message: 'Карта изменена. Сохранить перед закрытием?'
    });
    if (choice === 0) {
      win.webContents.send('menu:action', 'save-then-close');
    } else if (choice === 1) {
      allowClose = true;
      win.close();
    }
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
      label: 'Файл',
      submenu: [
        { label: 'Новая карта…', accelerator: 'CmdOrCtrl+N', click: () => send('menu:action', 'new') },
        { label: 'Открыть…', accelerator: 'CmdOrCtrl+O', click: () => send('menu:action', 'open') },
        { type: 'separator' },
        { label: 'Сохранить', accelerator: 'CmdOrCtrl+S', click: () => send('menu:action', 'save') },
        { label: 'Сохранить как…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('menu:action', 'save-as') },
        { type: 'separator' },
        { label: 'Экспорт PNG…', accelerator: 'CmdOrCtrl+E', click: () => send('menu:action', 'export') },
        { type: 'separator' },
        { label: 'Папка ассетов', click: () => shell.openPath(ensureDir(assetsDir())) },
        { type: 'separator' },
        { label: 'Выход', role: 'quit' }
      ]
    },
    {
      label: 'Правка',
      submenu: [
        { label: 'Отменить', accelerator: 'CmdOrCtrl+Z', click: () => send('menu:action', 'undo') },
        { label: 'Повторить', accelerator: 'CmdOrCtrl+Y', click: () => send('menu:action', 'redo') }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { label: 'Приблизить', accelerator: 'CmdOrCtrl+=', click: () => send('menu:action', 'zoom-in') },
        { label: 'Отдалить', accelerator: 'CmdOrCtrl+-', click: () => send('menu:action', 'zoom-out') },
        { label: 'Вписать карту', accelerator: 'CmdOrCtrl+0', click: () => send('menu:action', 'zoom-fit') },
        { type: 'separator' },
        { label: 'Сетка', accelerator: 'CmdOrCtrl+G', click: () => send('menu:action', 'toggle-grid') },
        { type: 'separator' },
        { label: 'Инструменты разработчика', accelerator: 'F12', role: 'toggleDevTools' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- IPC: файлы

function pickFilters() {
  return [{ name: 'Карта Atlas Forge', extensions: [MAP_EXT] }];
}

/**
 * Тестовый режим (ATLAS_TEST_DIR): диалоги заменяются фиксированными путями,
 * чтобы проверять сохранение/открытие/экспорт без участия человека.
 */
function fixedPath(name) {
  const dir = process.env.ATLAS_TEST_DIR;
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
        title: 'Сохранить карту',
        defaultPath: target || path.join(app.getPath('documents'), `Карта.${MAP_EXT}`),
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
      title: 'Открыть карту',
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
      title: 'Экспорт карты в PNG',
      defaultPath: path.join(app.getPath('pictures'), payload.defaultName || 'Карта.png'),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath;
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
    title: 'Папка с символами карты',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  writeSettings({ assetsDir: res.filePaths[0] });
  return { ok: true, dir: res.filePaths[0] };
});

ipcMain.handle('assets:read', async (_e, file) => {
  const dir = path.resolve(assetsDir());
  const full = path.resolve(file);
  if (!full.startsWith(dir)) return { ok: false, error: 'Файл вне папки ассетов' };
  const data = await fsp.readFile(full);
  const ext = path.extname(full).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return { ok: true, dataUrl: `data:${mime};base64,${data.toString('base64')}` };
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

// ---------------------------------------------------------------- lifecycle

app.whenReady().then(() => {
  // вторичный экземпляр уже попросил quit — окно ему не нужно
  if (!isPrimaryInstance) return;
  buildMenu();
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
