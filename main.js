'use strict';

const { app, BrowserWindow, ipcMain, dialog, Menu, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const zlib = require('zlib');
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const LOCALE_EN = require('./src/locales/en.js');
const chunkFiles = require('./src/lib/chunk-files.js');
const AssetFiles = require('./src/lib/asset-files.js');
const AssetMeta = require('./src/lib/asset-meta.js');
const SafeWrite = require('./src/lib/safe-write.js');
const Recovery = require('./src/lib/recovery.js');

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

// Иначе Windows показывает окно без значка в панели задач и путает группы окон.
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

/** @type {BrowserWindow | null} */
let win = null;
let currentMapPath = null;
// Открытый проект-чанки (папка). Пока он открыт, `.wmap` не сохраняется:
// бета — только просмотр.
let currentProjectPath = null;
let currentProjectChunk = 1024;
let largeProjectJob = null;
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
let mapReceiverReady = false;

// Загрузка страницы заканчивается раньше асинхронной настройки редактора.
ipcMain.on('map:receiver-ready', (event) => {
  if (!win || event.sender !== win.webContents) return;
  mapReceiverReady = true;
  const file = pendingMapPath;
  pendingMapPath = null;
  if (file) openFromShell(file);
});

async function openFromShell(file) {
  if (!file) return;
  if (!mapReceiverReady) {
    pendingMapPath = file;
    return;
  }
  try {
    const payload = {
      ok: true,
      path: file,
      name: path.basename(file),
      json: await fsp.readFile(file, 'utf8')
    };
    if (!win || !mapReceiverReady) {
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

function assetMetaPath() {
  return path.join(app.getPath('userData'), 'assets.json');
}

function readAssetMeta() {
  return AssetMeta.load(assetMetaPath(), readSettings().favorites || []);
}

function writeAssetMeta(changes) {
  return AssetMeta.patch(assetMetaPath(), changes, readSettings().favorites || []);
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

// ------------------------------------- настройки: сброс, резервная копия, перенос
//
// Реестр разделов живёт в renderer (`src/js/prefs.js`); здесь — только файлы.
// Сброс не пишет значение по умолчанию, а **удаляет ключ**: значение вернёт
// тот модуль, который настройку читает. Поэтому обновление программы улучшает
// и умолчания, а старый файл настроек не тянет их назад.

/** Раздел реестра → где он лежит. Должно совпадать с `AF.Prefs.SECTIONS`. */
const PREF_SECTIONS = {
  hotkeys: { storage: 'settings', key: 'hotkeys' },
  mapview: { storage: 'settings', key: 'mapView' },
  newmap: { storage: 'settings', key: 'newMap' },
  worldtypes: { storage: 'settings', key: 'worldTypes' },
  lang: { storage: 'settings', key: 'lang' },
  controls: { storage: 'settings', key: 'controls' },
  ui: { storage: 'settings', key: 'ui' },
  tools: { storage: 'settings', key: 'tools' },
  assets: { storage: 'settings', key: 'assets' },
  theme: { storage: 'theme' },
  appearance: { storage: 'appearance' }
};

/** Что сбрасывает «Сбросить всё». Избранное и папка ассетов — данные, не настройки. */
const PREF_RESET_KEYS = ['hotkeys', 'mapView', 'newMap', 'worldTypes', 'lang', 'controls', 'ui', 'tools', 'assets'];

/** Пределы переноса: файл настроек не должен превращаться в свалку. */
const PREF_EXPORT_LIMIT = 16 * 1024 * 1024;
const PREF_THEME_LIMIT = 4_500_000;
const PREF_APPEARANCE_LIMIT = 9_000_000;
const PREF_BACKUP_KEEP = 10;

function backupsDir() {
  return path.join(app.getPath('userData'), 'backups');
}

/** Запись через временный файл: оборванное сохранение не оставит половину JSON. */
function writeJsonAtomic(file, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
}

/** Оставить последние PREF_BACKUP_KEEP копий: имена начинаются с даты. */
function pruneBackups(dir) {
  try {
    const files = fs.readdirSync(dir)
      .filter((name) => /^prefs-.*\.json$/.test(name))
      .sort();
    for (const name of files.slice(0, Math.max(0, files.length - PREF_BACKUP_KEEP))) {
      fs.unlinkSync(path.join(dir, name));
    }
  } catch (err) {
    console.error('Не удалось почистить резервные копии:', err.message);
  }
}

/**
 * Снимок всех настроек перед разрушительным действием. Это не «карта» и не
 * библиотека — только три файла настроек; карты, шрифты и текстуры не трогаем.
 */
function snapshotPrefs(reason) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(ensureDir(backupsDir()), `prefs-${stamp}.json`);
  try {
    writeJsonAtomic(file, {
      app: 'stilus-prefs-backup',
      version: 1,
      reason: String(reason || ''),
      at: new Date().toISOString(),
      settings: readSettings(),
      theme: readTheme(),
      appearance: readAppearance()
    });
    pruneBackups(backupsDir());
    return file;
  } catch (err) {
    console.error('Не удалось сохранить резервную копию настроек:', err.message);
    return '';
  }
}

/** Удалить ключ из settings.json. true — ключ был. */
function deleteSetting(key) {
  const all = readSettings();
  if (!hasOwn(all, key)) return false;
  delete all[key];
  try {
    writeJsonAtomic(settingsPath(), all);
    return true;
  } catch (err) {
    console.error('Не удалось сбросить настройку', key + ':', err.message);
    return false;
  }
}

/** Удалить файл настроек. true — файл был. Ошибку не глотаем. */
function deletePrefFile(file) {
  try {
    fs.unlinkSync(file);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

function applyLangSideEffects() {
  uiLang = resolveUiLang(readSettings().lang);
  if (process.platform === 'darwin') buildMenu();
}

function resetPrefSection(id) {
  const section = PREF_SECTIONS[id];
  if (!section) return { ok: false, error: 'section' };
  const backup = snapshotPrefs('reset:' + id);
  const cleared = [];
  try {
    if (section.storage === 'settings') {
      if (deleteSetting(section.key)) cleared.push(section.key);
    } else {
      const file = section.storage === 'theme' ? themePath() : appearancePath();
      if (deletePrefFile(file)) cleared.push(section.storage);
    }
  } catch (err) {
    console.error('Сброс раздела', id + ':', err.message);
    return { ok: false, error: err.message, backup };
  }
  if (section.key === 'lang') applyLangSideEffects();
  return { ok: true, id, cleared, backup };
}

function resetAllPrefs() {
  const backup = snapshotPrefs('reset-all');
  const cleared = [];
  try {
    for (const key of PREF_RESET_KEYS) {
      if (deleteSetting(key)) cleared.push(key);
    }
    if (deletePrefFile(themePath())) cleared.push('theme');
    if (deletePrefFile(appearancePath())) cleared.push('appearance');
  } catch (err) {
    console.error('Сброс всех настроек:', err.message);
    return { ok: false, error: err.message, backup };
  }
  applyLangSideEffects();
  return { ok: true, cleared, backup };
}

/** Разделы реестра, которые реально есть в файле — для отчёта окну. */
function prefIdsInSettings(settings) {
  const ids = [];
  for (const [id, section] of Object.entries(PREF_SECTIONS)) {
    if (section.storage !== 'settings') continue;
    if (hasOwn(settings, section.key)) ids.push(id);
  }
  return ids;
}

/** Настройки для переноса: без путей и избранного, они привязаны к машине. */
function exportPayload() {
  const settings = readSettings();
  delete settings.assetsDir;
  delete settings.favorites;
  return {
    app: 'stilus-settings',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    theme: readTheme(),
    appearance: readAppearance()
  };
}

/** Проверить и разложить импорт по файлам. Возвращает `{ ok, sections }`. */
function importPrefs(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'format' };
  if (data.app !== 'stilus-settings') return { ok: false, error: 'format' };
  if (Number(data.version) > 1) return { ok: false, error: 'version' };

  const settings = data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
    ? data.settings : null;
  const theme = data.theme && typeof data.theme === 'object' && !Array.isArray(data.theme) ? data.theme : null;
  const appearance = data.appearance && typeof data.appearance === 'object' && !Array.isArray(data.appearance)
    ? data.appearance : null;
  if (!settings && !theme && !appearance) return { ok: false, error: 'empty' };

  // Сначала проверяем всё, потом пишем: половина импорта хуже отказа.
  const next = readSettings();
  const imported = [];
  if (settings) {
    if (hasOwn(settings, 'lang')) {
      const lang = settings.lang;
      if (lang !== 'auto' && lang !== 'ru' && lang !== 'en') return { ok: false, error: 'lang' };
      next.lang = lang;
      imported.push('lang');
    }
    for (const [id, key, limit] of [
      ['hotkeys', 'hotkeys', 20000],
      ['mapview', 'mapView', 20000],
      ['newmap', 'newMap', 4000],
      ['controls', 'controls', 4000],
      ['ui', 'ui', 2000],
      ['tools', 'tools', 8000],
      ['assets', 'assets', 4000]
    ]) {
      if (!hasOwn(settings, key)) continue;
      const value = settings[key];
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: id };
      let json;
      try {
        json = JSON.stringify(value);
      } catch {
        return { ok: false, error: id };
      }
      if (json.length > limit) return { ok: false, error: id };
      next[key] = JSON.parse(json);
      imported.push(id);
    }
    // Свои типы мира — массив, а не объект, поэтому отдельной веткой.
    if (hasOwn(settings, 'worldTypes')) {
      const list = settings.worldTypes;
      if (!Array.isArray(list)) return { ok: false, error: 'worldtypes' };
      let json;
      try {
        json = JSON.stringify(list);
      } catch {
        return { ok: false, error: 'worldtypes' };
      }
      if (json.length > 12000) return { ok: false, error: 'worldtypes' };
      next.worldTypes = JSON.parse(json);
      imported.push('worldtypes');
    }
  }
  let themeJson = null;
  if (theme) {
    try {
      themeJson = JSON.stringify(theme);
    } catch {
      return { ok: false, error: 'theme' };
    }
    if (themeJson.length > PREF_THEME_LIMIT) return { ok: false, error: 'theme' };
    imported.push('theme');
  }
  let appearanceJson = null;
  if (appearance) {
    try {
      appearanceJson = JSON.stringify(appearance);
    } catch {
      return { ok: false, error: 'appearance' };
    }
    if (appearanceJson.length > PREF_APPEARANCE_LIMIT) return { ok: false, error: 'appearance' };
    imported.push('appearance');
  }

  const backup = snapshotPrefs('import');
  try {
    if (settings) writeJsonAtomic(settingsPath(), next);
    if (themeJson) writeJsonAtomic(themePath(), themeJson);
    else if (data.theme === null) deletePrefFile(themePath());
    if (appearanceJson) writeJsonAtomic(appearancePath(), appearanceJson);
    else if (data.appearance === null) deletePrefFile(appearancePath());
  } catch (err) {
    console.error('Импорт настроек:', err.message);
    return { ok: false, error: err.message, backup };
  }
  if (settings && hasOwn(settings, 'lang')) applyLangSideEffects();
  return { ok: true, sections: imported, backup };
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
  // Окно не должно быть больше рабочего стола. При масштабе Windows 125–150 %
  // 1500 «точек» не помещаются на экран 1366, и правый край — панель свойств,
  // кнопки окна — уезжал за границу экрана; человек видел обрезанную панель.
  let area = null;
  try {
    area = screen.getPrimaryDisplay().workAreaSize;
  } catch {
    area = null;
  }
  const wantWidth = custom ? Number(custom[1]) : 1500;
  const wantHeight = custom ? Number(custom[2]) : 950;
  const width = area ? Math.min(wantWidth, area.width) : wantWidth;
  const height = area ? Math.min(wantHeight, area.height) : wantHeight;
  win = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(1120, width),
    minHeight: Math.min(700, height),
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

  // Падение рендерера раньше давало пустое окно без единого слова: человек
  // видел белый прямоугольник и не знал, ждать ему или закрывать. Теперь
  // показываем причину и предлагаем перезагрузить окно — копия несохранённой
  // работы обычно уже лежит на диске и будет предложена при старте.
  win.webContents.on('render-process-gone', (_event, details) => {
    logCrash('render-process-gone', JSON.stringify(details));
    if (!win || win.isDestroyed()) return;
    const recovery = fs.existsSync(recoveryFile());
    const buttons = recovery ? [t('Перезагрузить окно'), t('Закрыть')] : [t('Закрыть')];
    dialog.showMessageBox(win, {
      type: 'error',
      title: APP_NAME,
      message: t('Окно редактора упало'),
      detail: recovery
        ? t('Причина:') + ' ' + (details && details.reason ? details.reason : '?') + '\n\n' +
          t('Несохранённая работа записана в файл восстановления и будет предложена при следующем запуске.')
        : t('Причина:') + ' ' + (details && details.reason ? details.reason : '?'),
      buttons,
      defaultId: 0,
      noLink: true
    }).then(({ response }) => {
      if (!win || win.isDestroyed()) return;
      if (recovery && response === 0) win.reload();
    }).catch(() => {});
  });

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
    mapReceiverReady = false;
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
        { label: t('Открыть проект-чанки (бета)…'), click: () => send('menu:action', 'project-open') },
        { label: t('Сохранить как проект-чанки (бета)…'), click: () => send('menu:action', 'project-save') },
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

async function renameDirWithRetry(from, to) {
  let last;
  for (let attempt = 0; attempt < 8; attempt++) {
    try { await fsp.rename(from, to); return; } catch (err) {
      last = err;
      if (!err || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
      await new Promise(resolve => setTimeout(resolve, 80 * (attempt + 1)));
    }
  }
  throw last;
}

// ------------------------------------ восстановление несохранённой работы
//
// Автосохранение пишет копию карты не в файл пользователя, а в отдельную
// папку в userData. Смысл: обрыв питания, падение рендерера или закрытие
// окна без сохранения не должны стоить работы. Копия живёт до первого
// успешного сохранения этой карты или до явного «удалить».
//
// Формат копии — тот же `.wmap`, поэтому восстановление не отдельный путь
// загрузки, а обычное открытие с другим источником.

function recoveryDir() {
  return path.join(app.getPath('userData'), 'recovery');
}

function recoveryFile() {
  return path.join(recoveryDir(), `map.${MAP_EXT}`);
}

function recoveryMetaPath() {
  return path.join(recoveryDir(), 'meta.json');
}

function deferredRecovery() {
  return { file: path.join(recoveryDir(), 'deferred', `map.${MAP_EXT}`),
    metaPath: path.join(recoveryDir(), 'deferred', 'meta.json') };
}

function sketchRecovery(id) {
  const dir = path.join(recoveryDir(), 'sketches');
  return { file: path.join(dir, `${id}.${MAP_EXT}`), metaPath: path.join(dir, `${id}.json`) };
}

function offeredRecovery() {
  const deferred = deferredRecovery();
  if (Recovery.info(deferred).exists) return deferred;
  const active = { file: recoveryFile(), metaPath: recoveryMetaPath() };
  if (Recovery.info(active).exists) return active;
  const dir = path.dirname(sketchRecovery('draft').file);
  let names;
  try { names = fs.readdirSync(dir); } catch { return active; }
  let latest = null;
  for (const name of names) {
    const id = path.parse(name).name;
    if (!/^[a-f0-9]{32}$/.test(id) || !name.endsWith('.' + MAP_EXT)) continue;
    const paths = sketchRecovery(id);
    const info = Recovery.info(paths);
    if (info.exists && (!latest || info.meta.savedAt > latest.savedAt)) {
      latest = { paths, savedAt: info.meta.savedAt };
    }
  }
  return latest?.paths || active;
}

let openedRecovery = null;

/**
 * Удалить копию. `onlyPath` защищает чужую работу: если копия относится к
 * другой карте, её не трогаем — это единственный экземпляр.
 */
function dropRecovery(onlyPath) {
  return Recovery.drop({ file: recoveryFile(), metaPath: recoveryMetaPath() }, onlyPath);
}

/**
 * Сбой в журнал. Файл нужен, потому что диалог человек закроет и забудет,
 * а разбираться в «почему упало» придётся по чему-то.
 */
function logCrash(kind, detail) {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(
      path.join(dir, 'crash.log'),
      `${new Date().toISOString()} ${kind}: ${detail}\n`,
      'utf8'
    );
  } catch {
    // журнал не имеет права мешать работе программы
  }
}

ipcMain.handle('map:save', async (_e, payload) => {
  if (currentProjectPath) return { ok: false, error: 'project' };
  const firstSketchSave = payload.sketch === true && !currentMapPath;
  let target = currentMapPath;
  if (!target || payload.saveAs) {
    const fixed = fixedPath(payload.sketch ? `world-from-sketch.${MAP_EXT}` : `map.${MAP_EXT}`);
    if (fixed) {
      target = fixed;
    } else {
      const res = await dialog.showSaveDialog(win, {
        title: t('Сохранить карту'),
        defaultPath: target || path.join(app.getPath('documents'),
          payload.sketch ? `World.${MAP_EXT}` : `Map.${MAP_EXT}`),
        filters: pickFilters()
      });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      target = res.filePath;
    }
  }
  try {
    // Копия предыдущей версии — до подмены файла. Копия не обязательна:
    // если места нет, карту всё равно надо сохранить.
    if (!firstSketchSave) SafeWrite.copyBackup(target);
    SafeWrite.writeFileAtomic(target, payload.json, 'utf8', { exclusive: firstSketchSave });
  } catch (err) {
    if (firstSketchSave && err.code === 'EEXIST') return { ok: false, exists: true };
    return { ok: false, error: String((err && err.message) || err) };
  }
  currentMapPath = target;
  rememberRecentMap(target);
  hasUnsavedChanges = false;
  // Работа легла в файл — файл восстановления больше не нужен.
  dropRecovery(target);
  if (openedRecovery && payload.recoveryToken === openedRecovery.token) {
    Recovery.drop(openedRecovery.paths);
    openedRecovery = null;
  }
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
  rememberRecentMap(file);
  currentProjectPath = null;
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
    const json = await fsp.readFile(file, 'utf8');
    rememberRecentMap(file);
    return { ok: true, path: file, name: path.basename(file), json };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('map:adopt', (_e, file, dirty) => {
  if (file === null || (typeof file === 'string' && file)) {
    currentMapPath = file;
    currentProjectPath = null;
    hasUnsavedChanges = dirty === true;
  }
  return true;
});

ipcMain.handle('map:current-path', () => currentMapPath);

function recentMaps() {
  const list = readSettings().recentMaps;
  return (Array.isArray(list) ? list : []).filter((file) => typeof file === 'string' && fs.existsSync(file)).slice(0, 8);
}

function rememberRecentMap(file) {
  if (typeof file !== 'string' || !file) return;
  const clean = path.resolve(file);
  writeSettings({ recentMaps: [clean, ...recentMaps().filter((item) => path.resolve(item) !== clean)].slice(0, 8) });
  if (process.platform !== 'linux') app.addRecentDocument(clean);
}

ipcMain.handle('map:recent', () => recentMaps());

ipcMain.handle('map:reveal', async () => {
  if (!currentMapPath || !fs.existsSync(currentMapPath)) return { ok: false, error: 'missing' };
  shell.showItemInFolder(currentMapPath);
  return { ok: true, path: currentMapPath };
});

ipcMain.handle('map:reveal-project', async () => {
  const target = currentProjectPath || (currentMapPath ? path.dirname(currentMapPath) : app.getPath('documents'));
  const error = await shell.openPath(target);
  return error ? { ok: false, error } : { ok: true, path: target };
});

ipcMain.handle('map:sketch-stash', (_e, payload) => {
  if (typeof payload?.json !== 'string' || !payload.json) return { ok: false };
  try {
    const id = require('crypto').randomBytes(16).toString('hex');
    Recovery.write(sketchRecovery(id), payload.json, {
      path: currentMapPath, name: payload.name, w: payload.w, h: payload.h, savedAt: Date.now()
    });
    // Если исходник уже был восстановлен, свежий снимок заменяет прежний.
    if (openedRecovery && payload.recoveryToken === openedRecovery.token) {
      Recovery.drop(openedRecovery.paths);
      openedRecovery = null;
    }
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ------------------------------------------------- IPC: автосохранение
//
// Отдельный канал, а не `map:save`: автосохранение не имеет права трогать
// файл пользователя и не должно спрашивать путь. Оно пишет копию в userData.

ipcMain.handle('map:autosave', async (_e, payload) => {
  if (!payload || typeof payload.json !== 'string' || !payload.json) {
    return { ok: false, error: 'пустой payload' };
  }
  try {
    const meta = {
      path: currentMapPath || null,
      name: payload.name || (currentMapPath ? path.basename(currentMapPath) : null),
      w: Number(payload.w) || 0,
      h: Number(payload.h) || 0,
      savedAt: Date.now()
    };
    Recovery.write({ file: recoveryFile(), metaPath: recoveryMetaPath() }, payload.json, meta);
    return { ok: true, savedAt: meta.savedAt };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/** Есть ли что восстанавливать. Устаревшую копию (карта сохранена позже) не предлагаем. */
ipcMain.handle('map:recovery-info', () =>
  Recovery.info(offeredRecovery()));

ipcMain.handle('map:recovery-later', () => {
  try {
    const selected = offeredRecovery();
    if (selected.file === recoveryFile()) Recovery.defer(selected, deferredRecovery());
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

async function openRecovery(selected) {
  try {
    const json = await fsp.readFile(selected.file, 'utf8');
    const meta = Recovery.readMeta(selected.metaPath) || {};
    const token = require('crypto').randomBytes(16).toString('hex');
    openedRecovery = { token, paths: selected };
    const source = meta.path && fs.existsSync(meta.path) ? meta.path : null;
    // Восстановленная карта сразу привязана к своему файлу: Ctrl+S перезапишет
    // именно его, а не спросит новый путь.
    currentMapPath = source;
    currentProjectPath = null;
    hasUnsavedChanges = true;
    return {
      ok: true,
      path: source,
      name: (source && path.basename(source)) || meta.name || t('Восстановленная карта'),
      json,
      recovery: true,
      recoveryToken: token
    };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

ipcMain.handle('map:recovery-open', () => openRecovery(offeredRecovery()));

ipcMain.handle('map:sketch-return', (_e, id) => {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return { ok: false };
  return openRecovery(sketchRecovery(id));
});

ipcMain.handle('map:recovery-drop', () => Recovery.drop(offeredRecovery()));

// --------------------------------------------------------- IPC: проект-чанки
// Синхронное чтение чанка: его просит ChunkDoc прямо во время отрисовки.
// Это единственный sync-канал; файл уровня — 4 КБ…1 МБ, а кэш масок живёт
// в renderer, поэтому main читает диск один раз на чанк.
ipcMain.handle('project:close', () => {
  currentProjectPath = null;
  return true;
});

ipcMain.handle('project:save-chunks', async (_e, chunks) => {
  if (!currentProjectPath) return { ok: false, error: 'проект не открыт' };
  if (!Array.isArray(chunks) || !chunks.length) return { ok: true, chunks: 0 };
  try {
    const saved = chunkFiles.saveChunks(currentProjectPath, currentProjectChunk, chunks);
    hasUnsavedChanges = false;
    return { ok: true, chunks: saved.chunks, bytes: saved.bytes };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

let projectMetaQueue = Promise.resolve();
ipcMain.handle('project:update-meta', (_e, payload) => {
  const projectPath = currentProjectPath;
  const work = () => updateProjectMetadata(projectPath, payload);
  const result = projectMetaQueue.then(work, work);
  projectMetaQueue = result.catch(() => {});
  return result;
});

async function updateProjectMetadata(projectPath, payload) {
  if (!projectPath) return { ok: false, error: 'проект не открыт' };
  try {
    const indexPath = path.join(projectPath, 'index.json');
    const data = JSON.parse(await fsp.readFile(indexPath, 'utf8'));
    const seen = new Set();
    if (Object.prototype.hasOwnProperty.call(payload || {}, 'regions')) data.regions = (Array.isArray(payload && payload.regions) ? payload.regions : []).slice(0, 200).map((r, i) => {
      if (!r || typeof r !== 'object') return null;
      let id = String(r.id || `region-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      if (!id || seen.has(id)) id = `region-${i + 1}`;
      seen.add(id);
      const x0 = Math.max(0, Math.min(data.w - 1, Math.round(Number(r.x0) || 0)));
      const y0 = Math.max(0, Math.min(data.h - 1, Math.round(Number(r.y0) || 0)));
      const x1 = Math.max(x0 + 1, Math.min(data.w, Math.round(Number(r.x1) || data.w)));
      const y1 = Math.max(y0 + 1, Math.min(data.h, Math.round(Number(r.y1) || data.h)));
      const camera = r.camera || {};
      return { id, name: String(r.name || `Регион ${i + 1}`).trim().slice(0, 80), x0, y0, x1, y1,
        camera: { cx: Math.max(x0, Math.min(x1, Number(camera.cx) || (x0 + x1) / 2)),
          cy: Math.max(y0, Math.min(y1, Number(camera.cy) || (y0 + y1) / 2)),
          zoom: Math.max(0.02, Math.min(12, Number(camera.zoom) || 1)) } };
    }).filter(Boolean);
    if (Object.prototype.hasOwnProperty.call(payload || {}, 'forests')) {
      const Forests = require('./src/js/forests');
      const forests = Forests.readAll(payload.forests);
      if (!Array.isArray(payload.forests) || payload.forests.length !== forests.length) throw new Error('Некорректные данные лесов');
      data.forests = forests;
    }
    if (Object.prototype.hasOwnProperty.call(payload || {}, 'layers')) {
      if (!Array.isArray(payload.layers) || payload.layers.length > 200) throw new Error('Некорректные слои');
      data.layers = payload.layers.map(l => ({ id: String(l.id).slice(0, 80), name: String(l.name).slice(0, 120),
        visible: l.visible !== false, locked: l.locked === true, opacity: Math.max(0, Math.min(1, Number(l.opacity ?? 1) || 0)) }));
    }
    if (Object.prototype.hasOwnProperty.call(payload || {}, 'cities')) {
      if (!Array.isArray(payload.cities)) throw new Error('Некорректные города');
      data.cities = require('./src/js/city-data').readCities(payload.cities);
    }
    SafeWrite.writeFileAtomic(indexPath, JSON.stringify(data), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

ipcMain.on('project:read-chunk', (e, cx, cy, level) => {
  if (!currentProjectPath) {
    e.returnValue = null;
    return;
  }
  const data = chunkFiles.readChunk(
    currentProjectPath,
    Number(cx) | 0,
    Number(cy) | 0,
    Number(level) | 0,
    currentProjectChunk
  );
  e.returnValue = data ? new Uint8Array(data) : null;
});
// Проект — папка с index.json и chunks/l0…l6. Пока это бета только для
// просмотра: создание из открытой `.wmap` и открытие папки.

/** Похоже ли это на проект-чанки: папка с index.json нашего формата. */
function isChunkProjectDir(dir) {
  try {
    if (!fs.statSync(dir).isDirectory()) return false;
    const data = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
    return !!data && data.format === 'chunk-project';
  } catch (_) {
    return false;
  }
}

ipcMain.handle('project:open', async () => {
  let dir;
  const fixed = fixedPath('project.stilus');
  if (fixed && fs.existsSync(path.join(fixed, 'index.json'))) {
    dir = fixed;
  } else {
    const res = await dialog.showOpenDialog(win, {
      title: t('Открыть проект-чанки'),
      properties: ['openDirectory']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    dir = res.filePaths[0];
  }
  try {
    const raw = await fsp.readFile(path.join(dir, 'index.json'), 'utf8');
    const data = JSON.parse(raw);
    if (!data || data.format !== 'chunk-project' || !fs.existsSync(path.join(dir, 'chunks'))) {
      return { ok: false, error: 'Это не проект-чанки: нужен index.json с format="chunk-project" и папка chunks.' };
    }
    chunkFiles.recoverSave(dir, Number(data.chunk) || chunkFiles.CHUNK);
    currentProjectPath = dir;
    currentProjectChunk = Number(data.chunk) || chunkFiles.CHUNK;
    currentMapPath = null;
    hasUnsavedChanges = false;
    return { ok: true, path: dir, name: path.basename(dir), json: raw };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('project:create', async (_e, payload) => {
  if (!payload || typeof payload.json !== 'string') return { ok: false, error: 'нет данных карты' };
  let data;
  try {
    data = JSON.parse(payload.json);
  } catch (err) {
    return { ok: false, error: 'битый JSON карты' };
  }
  const w = Math.round(Number(data.w) || 0);
  const h = Math.round(Number(data.h) || 0);
  if (!w || !h || typeof data.mask !== 'string') return { ok: false, error: 'в данных нет маски' };
  let mask;
  try {
    mask = zlib.inflateRawSync(Buffer.from(data.mask, 'base64'));
  } catch (err) {
    return { ok: false, error: 'маска не распаковалась' };
  }
  if (mask.length !== w * h) return { ok: false, error: `маска ${mask.length} байт, а лист ${w} × ${h}` };

  let target = fixedPath('project.stilus');
  if (!target) {
    const res = await dialog.showSaveDialog(win, {
      title: t('Сохранить как проект-чанки'),
      defaultPath: path.join(app.getPath('documents'), 'Map.stilus'),
      buttonLabel: t('Сохранить')
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath.replace(/[\\/]+$/, '');
  }
  const exists = fs.existsSync(target);
  if (exists) {
    const st = fs.statSync(target);
    if (!st.isDirectory()) {
      return { ok: false, error: 'Это файл, а не папка проекта. Выберите другое имя.' };
    }
    if (fs.readdirSync(target).length && !isChunkProjectDir(target)) {
      return { ok: false, error: 'Папка уже существует и не пуста. Выберите другое имя.' };
    }
  }
  const index = Object.assign({}, data);
  delete index.mask;
  index.format = 'chunk-project';
  index.chunk = chunkFiles.CHUNK;
  index.levels = chunkFiles.LEVELS;

  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`;
  const backup = exists ? `${target}.old-${process.pid}-${Date.now()}` : null;
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
    const stats = chunkFiles.writeProject(tmp, mask, w, h, index, {
      chunk: chunkFiles.CHUNK,
      levels: chunkFiles.LEVELS
    });
    // Перезапись проекта: сначала отводим старую папку в сторону, чтобы
    // неудачное переименование не оставило человека без обоих проектов.
    if (backup) fs.renameSync(target, backup);
    await renameDirWithRetry(tmp, target);
    if (backup) fs.rmSync(backup, { recursive: true, force: true });
    currentProjectPath = target;
    currentProjectChunk = chunkFiles.CHUNK;
    currentMapPath = null;
    hasUnsavedChanges = false;
    return {
      ok: true,
      path: target,
      name: path.basename(target),
      json: JSON.stringify(index),
      bytes: stats.bytes,
      ms: stats.ms
    };
  } catch (err) {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch (_) { /* временная папка могла не создаться */ }
    if (backup && fs.existsSync(backup) && !fs.existsSync(target)) {
      try { fs.renameSync(backup, target); } catch (_) { /* вернуть не вышло */ }
    }
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('project:create-large', async (_e, payload) => {
  if (largeProjectJob) return { ok: false, error: 'Другой большой проект уже создаётся' };
  const worldW = Math.round(Number(payload && payload.w) || 0);
  const worldH = Math.round(Number(payload && payload.h) || 0);
  const coarseW = Math.round(Number(payload && payload.coarseW) || 0);
  const coarseH = Math.round(Number(payload && payload.coarseH) || 0);
  const mask = payload && payload.coarseMask;
  const testSize = !!process.env.STILUS_TEST_DIR && worldW >= 1024 && worldH >= 1024 && coarseW >= 32 && coarseH >= 32;
  const releaseSize = [8192, 16384, 32768].includes(worldW) && worldH >= 4096 && worldH <= worldW &&
    worldW % 256 === 0 && worldH % 256 === 0 && coarseW === worldW / 16 && coarseH === worldH / 16;
  if ((!releaseSize && !testSize) || worldW / coarseW !== worldH / coarseH || !mask || mask.length !== coarseW * coarseH) {
    return { ok: false, error: 'Неверные параметры большого мира' };
  }
  let target = fixedPath('project.stilus');
  if (!target) {
    const res = await dialog.showSaveDialog(win, {
      title: t('Создать большой проект-чанки'),
      defaultPath: path.join(app.getPath('documents'), 'Big-World.stilus'),
      buttonLabel: t('Создать')
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath.replace(/[\\/]+$/, '');
  }
  if (fs.existsSync(target) && (!fs.statSync(target).isDirectory() || fs.readdirSync(target).length)) {
    return { ok: false, error: 'Папка уже существует и не пуста. Выберите другое имя.' };
  }
  const index = Object.assign({}, payload.index || {}, {
    format: 'chunk-project', w: worldW, h: worldH, seed: Number(payload.seed) | 0,
    chunk: chunkFiles.CHUNK, levels: chunkFiles.LEVELS
  });
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`;
  const job = { tmp, workers: new Set(), canceled: false };
  largeProjectJob = job;
  try {
    const workerCount = 2;
    const progress = Array.from({ length: workerCount }, () => ({ done: 0, total: 0, stored: 0 }));
    const runWorker = id => new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'src', 'lib', 'chunk-worldgen-worker.js'), { workerData: {
        dir: tmp, index, coarseW, coarseH, worldW, worldH, seed: index.seed,
        coarseMask: Uint8Array.from(mask).buffer, rowStart: id, rowStep: workerCount, writeIndex: false
      }});
      job.workers.add(worker);
      worker.on('message', msg => {
        if (msg.type === 'progress') {
          progress[id] = msg;
          send('project-create-progress', progress.reduce((a, p) => ({
            type: 'progress', done: a.done + p.done, total: a.total + p.total, stored: a.stored + p.stored
          }), { done: 0, total: 0, stored: 0 }));
        } else if (msg.type === 'done') resolve(msg);
        else if (msg.type === 'error') reject(new Error(msg.error));
      });
      worker.on('error', reject);
      worker.on('exit', code => {
        job.workers.delete(worker);
        if (job.canceled) reject(Object.assign(new Error('Создание отменено'), { canceled: true }));
        else if (code !== 0) reject(new Error(`worker завершился с кодом ${code}`));
      });
    });
    const parts = await Promise.all(Array.from({ length: workerCount }, (_, id) => runWorker(id)));
    const result = parts.reduce((a, p) => ({
      chunks: a.chunks + p.chunks, stored: a.stored + p.stored, bytes: a.bytes + p.bytes
    }), { chunks: 0, stored: 0, bytes: 0 });
    fs.writeFileSync(path.join(tmp, 'index.json'), JSON.stringify(index), 'utf8');
    if (fs.existsSync(target)) fs.rmdirSync(target);
    await renameDirWithRetry(tmp, target);
    currentProjectPath = target;
    currentProjectChunk = chunkFiles.CHUNK;
    currentMapPath = null;
    hasUnsavedChanges = false;
    return { ok: true, path: target, name: path.basename(target), json: JSON.stringify(index), ...result };
  } catch (err) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* временная папка */ }
    if (job.canceled || (err && err.canceled)) return { ok: false, canceled: true };
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (largeProjectJob === job) largeProjectJob = null;
  }
});

ipcMain.handle('project:cancel-large', async () => {
  const job = largeProjectJob;
  if (!job) return { ok: true, active: false };
  job.canceled = true;
  await Promise.allSettled(Array.from(job.workers, worker => worker.terminate()));
  try { fs.rmSync(job.tmp, { recursive: true, force: true }); } catch (_) { /* create-large повторит уборку */ }
  return { ok: true, active: true };
});

ipcMain.handle('app:memory', () => {
  const metrics = app.getAppMetrics();
  let workingSetKB = 0;
  let privateKB = 0;
  const byType = {};
  for (const m of metrics) {
    workingSetKB += m.memory ? m.memory.workingSetSize : 0;
    privateKB += m.memory ? m.memory.privateBytes : 0;
    const type = m.type || 'Unknown';
    const row = byType[type] || (byType[type] = { workingSetMB: 0, privateMB: 0, processes: 0 });
    row.workingSetMB += Math.round((m.memory ? m.memory.workingSetSize : 0) / 1024);
    row.privateMB += Math.round((m.memory ? m.memory.privateBytes : 0) / 1024);
    row.processes++;
  }
  return {
    workingSetMB: Math.round(workingSetKB / 1024),
    privateMB: Math.round(privateKB / 1024),
    processes: metrics.length,
    byType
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

// Масштаб оболочки: зум страницы Electron. Вместе с интерфейсом растёт и
// холст (devicePixelRatio), поэтому карта остаётся резкой. Пределы 80–150 %.
ipcMain.handle('window:zoom', (_e, factor) => {
  if (!win) return false;
  const n = Number(factor);
  const value = Number.isFinite(n) ? Math.min(1.5, Math.max(0.8, n)) : 1;
  win.webContents.setZoomFactor(value);
  return value;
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

let pngStream = null;
ipcMain.handle('png:begin-stream', async (event, payload) => {
  if (pngStream) return { ok: false, error: 'Экспорт уже выполняется' };
  const fixed = fixedPath('export.png');
  let target = fixed;
  if (!target) {
    const res = await dialog.showSaveDialog(win, {
      title: t('Экспорт карты в PNG'),
      defaultPath: path.join(app.getPath('pictures'), payload.defaultName || 'Map.png'),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath;
  }
  try {
    const { PngStream } = require('./src/lib/png-stream');
    pngStream = { owner: event.sender.id, writer: new PngStream(target, payload.width, payload.height) };
    const current = pngStream;
    event.sender.once('destroyed', () => {
      if (pngStream === current) { current.writer.abort(); pngStream = null; }
    });
    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('png:write-stream', async (event, payload) => {
  if (!pngStream || pngStream.owner !== event.sender.id) return { ok: false, error: 'Экспорт не начат' };
  try {
    await pngStream.writer.write(payload.bytes, payload.rows);
    return { ok: true };
  } catch (err) {
    pngStream.writer.abort(); pngStream = null;
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('png:end-stream', async (event) => {
  if (!pngStream || pngStream.owner !== event.sender.id) return { ok: false, error: 'Экспорт не начат' };
  const current = pngStream;
  try {
    await current.writer.finish();
    return { ok: true, path: current.writer.target };
  } catch (err) {
    current.writer.abort();
    return { ok: false, error: err.message };
  } finally { pngStream = null; }
});

ipcMain.handle('png:abort-stream', (event) => {
  if (pngStream && pngStream.owner === event.sender.id) { pngStream.writer.abort(); pngStream = null; }
});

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

ipcMain.handle('assets:choose', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: t('Папка с символами карты'),
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
  writeSettings({ assetsDir: res.filePaths[0] });
  startAssetWatcher();
  return { ok: true, dir: res.filePaths[0] };
});

ipcMain.handle('assets:read', async (_e, file) => {
  const dir = path.resolve(assetsDir());
  const full = path.resolve(file);
  // startsWith(dir) пропускал бы соседнюю папку с тем же началом имени
  // (…\assets-evil рядом с …\assets), поэтому сверяем относительный путь.
  const rel = path.relative(dir, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return { ok: false, error: t('Файл вне папки ассетов') };
  }
  const data = await fsp.readFile(full);
  const ext = path.extname(full).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return { ok: true, dataUrl: `data:${mime};base64,${data.toString('base64')}` };
});

// ---------------------------------------------------- IPC: библиотека ассетов
// Новые каналы: скан без пикселей, миниатюры, байты. Старые `assets:list` и
// `assets:read` остаются для совместимости: на них ещё завязаны тесты и
// отладочные сценарии.
//
// Миниатюры генерирует renderer (createImageBitmap не блокирует main и умеет
// все растровые форматы), main только читает и пишет кэш на диске.

const THUMB_DEFAULT_MB = 256;
const THUMB_MAX_BYTES = 2 * 1024 * 1024;

function assetCacheLimitMB() {
  const settings = readSettings();
  const value = settings.assets && Number(settings.assets.cacheMB);
  return Math.max(64, Math.min(2048, Number.isFinite(value) ? Math.round(value) : THUMB_DEFAULT_MB));
}

function thumbsRoot() {
  return ensureDir(path.join(app.getPath('userData'), 'thumbs'));
}

/** Папка кэша текущей библиотеки; путь входит в id, поэтому наборы не смешиваются. */
function thumbsDir() {
  return ensureDir(path.join(thumbsRoot(), AssetFiles.libraryId(assetsDir())));
}

function assetFull(rel) {
  return AssetFiles.resolveRel(assetsDir(), rel);
}

function thumbFile(rel, info) {
  return path.join(thumbsDir(), `${AssetFiles.thumbKey(rel, info.mtime, info.size)}.webp`);
}

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= list.length) return;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

async function dirFiles(dir, acc = []) {
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await dirFiles(full, acc);
    else if (entry.isFile()) acc.push(full);
  }
  return acc;
}

let lastThumbTrim = 0;

/** Держит кэш в пределе: старые файлы по mtime удаляются первыми. */
async function trimThumbs(force = false) {
  const limitMb = assetCacheLimitMB();
  const now = Date.now();
  if (!force && now - lastThumbTrim < 30000) return;
  lastThumbTrim = now;
  try {
    const dir = thumbsDir();
    const files = await dirFiles(dir);
    const stats = [];
    let total = 0;
    for (const file of files) {
      try {
        const st = await fsp.stat(file);
        stats.push({ file, size: st.size, mtime: st.mtimeMs });
        total += st.size;
      } catch { /* файл уже удалён */ }
    }
    if (total <= limitMb * 1024 * 1024) return;
    stats.sort((a, b) => a.mtime - b.mtime);
    const target = limitMb * 0.8 * 1024 * 1024;
    for (const item of stats) {
      if (total <= target) break;
      try {
        await fsp.unlink(item.file);
        total -= item.size;
      } catch { /* занят — попробуем в следующий раз */ }
    }
  } catch {
    /* кэш — производное, ошибки не должны ломать библиотеку */
  }
}

ipcMain.handle('assets:scan', async () => {
  const dir = ensureDir(assetsDir());
  const lib = await AssetFiles.scanLibrary(dir);
  return {
    dir,
    items: lib.items.map(({ rel, name, group, ext }) => ({ rel, name, group, ext })),
    packs: lib.packs
  };
});

ipcMain.handle('assets:meta-get', () => readAssetMeta());

ipcMain.handle('assets:meta-set', async (_e, changes) => {
  try {
    return { ok: true, meta: await writeAssetMeta(changes) };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

function uniquePath(dir, name) {
  const ext = path.extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  let candidate = name;
  let i = 2;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${stem} (${i++})${ext}`;
    if (i > 999) break;
  }
  return path.join(dir, candidate);
}

/** Копирует файл или папку в библиотеку; конфликт — суффикс « (2)». */
async function copyIntoLibrary(source, targetDir) {
  const dir = ensureDir(targetDir);
  let stat;
  try { stat = await fsp.stat(source); } catch { return { skipped: true, error: 'missing' }; }
  if (stat.isFile()) {
    if (!AssetFiles.isImageName(source)) return { skipped: true };
    if (stat.size > 32 * 1024 * 1024) return { skipped: true, error: 'too-big' };
    const dst = uniquePath(dir, path.basename(source));
    await fsp.copyFile(source, dst);
    return { added: true, path: dst };
  }
  if (stat.isDirectory()) {
    const dst = uniquePath(dir, path.basename(source));
    await fsp.cp(source, dst, { recursive: true, force: false, errorOnExist: false });
    return { added: true, path: dst, dir: true };
  }
  return { skipped: true };
}

ipcMain.handle('assets:import', async (_e, payload) => {
  const paths = Array.isArray(payload && payload.paths) ? payload.paths.slice(0, 500) : [];
  const group = AssetFiles.cleanRel(payload && payload.group) || '';
  const base = ensureDir(assetsDir());
  const target = group ? path.join(base, ...group.split('/')) : base;
  const out = { ok: true, added: 0, skipped: 0, errors: [] };
  for (const source of paths) {
    if (typeof source !== 'string' || !source) continue;
    const full = path.resolve(source);
    const relFromBase = path.relative(path.resolve(base), full);
    if (relFromBase && !relFromBase.startsWith('..') && !path.isAbsolute(relFromBase)) {
      out.skipped++;
      continue;
    }
    try {
      const res = await copyIntoLibrary(full, target);
      if (res.added) out.added++;
      else {
        out.skipped++;
        if (res.error) out.errors.push({ path: full, error: res.error });
      }
    } catch (err) {
      out.errors.push({ path: full, error: String((err && err.message) || err) });
    }
  }
  return out;
});

ipcMain.handle('assets:import-dialog', async () => {
  const fixed = fixedPath('import.png');
  let files = [];
  if (fixed && fs.existsSync(fixed)) {
    files = [fixed];
  } else {
    const res = await dialog.showOpenDialog(win, {
      title: t('Добавить символы в библиотеку'),
      filters: [{ name: t('Изображения'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }],
      properties: ['openFile', 'multiSelections']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    files = res.filePaths;
  }
  const base = ensureDir(assetsDir());
  let added = 0;
  const errors = [];
  for (const file of files) {
    try {
      const res = await copyIntoLibrary(file, base);
      if (res.added) added++;
      else if (res.error) errors.push({ path: file, error: res.error });
    } catch (err) {
      errors.push({ path: file, error: String((err && err.message) || err) });
    }
  }
  return { ok: true, added, errors };
});

ipcMain.handle('assets:rename', async (_e, rel, newName) => {
  const clean = AssetFiles.cleanRel(rel);
  const full = clean ? assetFull(clean) : null;
  if (!full) return { ok: false, error: t('Файл вне папки ассетов') };
  const name = String(newName == null ? '' : newName).trim();
  if (!name || name.length > 120 || /[\\/:*?"<>|]/.test(name)) {
    return { ok: false, error: t('Недопустимое имя') };
  }
  const ext = path.extname(full);
  const nextFull = path.join(path.dirname(full), name.endsWith(ext) ? name : name + ext);
  if (path.resolve(nextFull) === path.resolve(full)) return { ok: true, rel: clean };
  if (fs.existsSync(nextFull)) return { ok: false, error: t('Файл с таким именем уже есть') };
  try {
    await fsp.rename(full, nextFull);
    const nextRel = AssetFiles.toRel(assetsDir(), nextFull);
    const meta = await readAssetMeta();
    const swap = (value) => (value === clean ? nextRel : value);
    meta.favorites = meta.favorites.map(swap);
    meta.hidden = meta.hidden.map(swap);
    meta.recent = meta.recent.map(swap);
    if (meta.sizeMul[clean] != null) {
      meta.sizeMul[nextRel] = meta.sizeMul[clean];
      delete meta.sizeMul[clean];
    }
    if (meta.tags[clean]) {
      meta.tags[nextRel] = meta.tags[clean];
      delete meta.tags[clean];
    }
    await AssetMeta.save(assetMetaPath(), meta);
    return { ok: true, rel: nextRel };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('assets:delete', async (_e, rel) => {
  const clean = AssetFiles.cleanRel(rel);
  const full = clean ? assetFull(clean) : null;
  if (!full) return { ok: false, error: t('Файл вне папки ассетов') };
  try {
    const meta = await readAssetMeta();
    meta.favorites = meta.favorites.filter((x) => x !== clean);
    meta.hidden = meta.hidden.filter((x) => x !== clean);
    meta.recent = meta.recent.filter((x) => x !== clean);
    delete meta.sizeMul[clean];
    delete meta.tags[clean];
    await AssetMeta.save(assetMetaPath(), meta);
    await shell.trashItem(full);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

// Слежение за папкой: добавленные/удалённые файлы подхватываются без «↻».
// На Linux recursive watch может быть недоступен — тогда остаётся ручное
// обновление и проверка при возврате в окно (renderer).
let assetWatcher = null;
let assetWatchTimer = null;

function stopAssetWatcher() {
  if (assetWatcher) {
    try { assetWatcher.close(); } catch { /* уже закрыт */ }
    assetWatcher = null;
  }
  if (assetWatchTimer) {
    clearTimeout(assetWatchTimer);
    assetWatchTimer = null;
  }
}

function startAssetWatcher() {
  stopAssetWatcher();
  const dir = ensureDir(assetsDir());
  try {
    assetWatcher = fs.watch(dir, { recursive: true }, (_event, name) => {
      if (name && String(name).startsWith('.samples-installed')) return;
      if (assetWatchTimer) clearTimeout(assetWatchTimer);
      assetWatchTimer = setTimeout(() => {
        assetWatchTimer = null;
        if (win && !win.isDestroyed()) win.webContents.send('assets:changed', { dir });
      }, 400);
    });
    assetWatcher.on('error', () => stopAssetWatcher());
  } catch {
    assetWatcher = null;
  }
}

ipcMain.handle('assets:info', async (_e, rels) => {
  const list = Array.isArray(rels) ? rels.slice(0, 20000) : [];
  const dir = assetsDir();
  return mapLimit(list, 16, async (rel) => {
    const full = AssetFiles.resolveRel(dir, rel);
    if (!full) return { rel, ok: false };
    const info = await AssetFiles.fileInfo(full);
    return { rel, ...info };
  });
});

ipcMain.handle('assets:bytes', async (_e, rel) => {
  const full = assetFull(rel);
  if (!full) return { ok: false, error: t('Файл вне папки ассетов') };
  try {
    const data = await fsp.readFile(full);
    return { ok: true, bytes: data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('assets:thumb-get', async (_e, rel) => {
  const clean = AssetFiles.cleanRel(rel);
  const full = clean ? assetFull(clean) : null;
  if (!full) return { ok: false, error: t('Файл вне папки ассетов') };
  try {
    const stat = await fsp.stat(full);
    const info = { mtime: Math.round(stat.mtimeMs), size: stat.size };
    const file = thumbFile(clean, info);
    const data = await fsp.readFile(file);
    return { ok: true, bytes: data, cached: true };
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: false, miss: true };
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('assets:thumb-put', async (_e, rel, bytes) => {
  const clean = AssetFiles.cleanRel(rel);
  const full = clean ? assetFull(clean) : null;
  if (!full) return { ok: false, error: t('Файл вне папки ассетов') };
  const data = Buffer.from(bytes || []);
  if (!data.length || data.length > THUMB_MAX_BYTES) return { ok: false, error: 'thumb-size' };
  try {
    const stat = await fsp.stat(full);
    const file = thumbFile(clean, { mtime: Math.round(stat.mtimeMs), size: stat.size });
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, data);
    await fsp.rename(tmp, file);
    await trimThumbs();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('assets:thumb-clear', async () => {
  const dir = thumbsDir();
  let removed = 0;
  let bytes = 0;
  try {
    const files = await dirFiles(dir);
    for (const file of files) {
      try {
        bytes += (await fsp.stat(file)).size;
        await fsp.unlink(file);
        removed++;
      } catch { /* пусто */ }
    }
  } catch { /* пусто */ }
  return { ok: true, removed, freedMB: Math.round(bytes / 1048576 * 10) / 10 };
});

ipcMain.handle('assets:cache-stats', async () => {
  const files = await dirFiles(thumbsDir()).catch(() => []);
  let bytes = 0;
  for (const file of files) {
    try { bytes += (await fsp.stat(file)).size; } catch { /* пусто */ }
  }
  return {
    files: files.length,
    mb: Math.round(bytes / 1048576 * 10) / 10,
    limitMb: assetCacheLimitMB()
  };
});

ipcMain.handle('assets:reveal', async (_e, rel) => {
  if (rel) {
    const full = assetFull(rel);
    if (full) {
      shell.showItemInFolder(full);
      return { ok: true };
    }
  }
  const dir = ensureDir(assetsDir());
  await shell.openPath(dir);
  return { ok: true, dir };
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

ipcMain.handle('settings:assets', () => {
  const raw = readSettings().assets;
  return raw && typeof raw === 'object' ? raw : {};
});

ipcMain.handle('settings:assets:set', (_e, value) => {
  const src = value && typeof value === 'object' ? value : {};
  const clean = {};
  if (['s', 'm', 'l'].includes(src.tile)) clean.tile = src.tile;
  if (['name', 'date', 'size'].includes(src.sort)) clean.sort = src.sort;
  if (src.autoRefresh != null) clean.autoRefresh = Boolean(src.autoRefresh);
  if (src.showHidden != null) clean.showHidden = Boolean(src.showHidden);
  if (src.cacheMB != null) {
    const n = Number(src.cacheMB);
    if (Number.isFinite(n)) clean.cacheMB = Math.max(64, Math.min(2048, Math.round(n)));
  }
  writeSettings({ assets: clean });
  return clean;
});

ipcMain.handle('settings:favorites', async () => {
  const meta = await readAssetMeta();
  return Array.isArray(meta.favorites) ? meta.favorites : [];
});

ipcMain.handle('settings:favorites:set', async (_e, list) => {
  const clean = Array.isArray(list)
    ? Array.from(new Set(list.filter((x) => typeof x === 'string' && x.length < 400))).slice(0, 2000)
    : [];
  await writeAssetMeta({ favorites: clean });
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

// Мышь и жесты: инверсия и скорость зума, кисть по Ctrl+колесу, панорама
// правой кнопкой. Такая же настройка программы, как клавиши.
ipcMain.handle('settings:controls', () => {
  const saved = readSettings().controls;
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
});

ipcMain.handle('settings:controls:set', (_e, controls) => {
  if (!controls || typeof controls !== 'object' || Array.isArray(controls)) return false;
  try {
    const json = JSON.stringify(controls);
    if (json.length > 4000) return false;
    writeSettings({ controls: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить настройки мыши:', err.message);
    return false;
  }
});

// Режим интерфейса и масштаб: { mode: 'simple'|'full', scale: 80…150 }.
ipcMain.handle('settings:ui', () => {
  const saved = readSettings().ui;
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
});

ipcMain.handle('settings:ui:set', (_e, ui) => {
  if (!ui || typeof ui !== 'object' || Array.isArray(ui)) return false;
  try {
    const json = JSON.stringify(ui);
    if (json.length > 2000) return false;
    writeSettings({ ui: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить настройки интерфейса:', err.message);
    return false;
  }
});

// Инструменты: кисти, перо, ширина реки, болото, штамп и умолчания подписей.
// Это память программы, а не данные карты: следующий запуск начинается с них.
ipcMain.handle('settings:tools', () => {
  const saved = readSettings().tools;
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
});

ipcMain.handle('settings:tools:set', (_e, tools) => {
  if (!tools || typeof tools !== 'object' || Array.isArray(tools)) return false;
  try {
    const json = JSON.stringify(tools);
    if (json.length > 8000) return false;
    writeSettings({ tools: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить настройки инструментов:', err.message);
    return false;
  }
});

// Свои типы мира: имя + снимок ползунков формы. Настройка программы, а в
// карте остаются сами числа (`world.params.profile`).
ipcMain.handle('settings:worldtypes', () => {
  const saved = readSettings().worldTypes;
  return Array.isArray(saved) ? saved : null;
});

ipcMain.handle('settings:worldtypes:set', (_e, list) => {
  if (!Array.isArray(list)) return false;
  try {
    const json = JSON.stringify(list);
    if (json.length > 12000) return false;
    writeSettings({ worldTypes: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить свои типы мира:', err.message);
    return false;
  }
});

// Привязки горячих клавиш: настройка программы, а не карты. Храним только
// отличия от значений по умолчанию (это решает renderer), поэтому файл маленький.
ipcMain.handle('settings:hotkeys', () => {  const saved = readSettings().hotkeys;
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

// Вид карты: пресет видимости слоёв (режим, флаги, скрытые категории
// символов и свои пресеты). Это настройка просмотра, а не данные карты,
// поэтому живёт рядом с горячими клавишами и языком, а не в `.wmap`.
ipcMain.handle('settings:mapview', () => {
  const saved = readSettings().mapView;
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
});

ipcMain.handle('settings:mapview:set', (_e, view) => {
  if (!view || typeof view !== 'object' || Array.isArray(view)) return false;
  try {
    const json = JSON.stringify(view);
    // защита от случайно раздутого файла настроек: 20 своих пресетов
    if (json.length > 20000) return false;
    writeSettings({ mapView: JSON.parse(json) });
    return true;
  } catch (err) {
    console.error('Не удалось сохранить вид карты:', err.message);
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

// Сброс настроек и перенос: раздел выбирает renderer (`AF.Prefs`), здесь —
// удаление ключа/файла и один JSON на все три файла. Перед разрушительным
// действием кладём копию в %APPDATA%\Stilus\backups.
ipcMain.handle('prefs:reset', (_e, id) => resetPrefSection(String(id || '')));

ipcMain.handle('prefs:reset-all', () => resetAllPrefs());

ipcMain.handle('prefs:export', async () => {
  const payload = exportPayload();
  let json;
  try {
    json = JSON.stringify(payload, null, 2);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (json.length > PREF_EXPORT_LIMIT) return { ok: false, error: 'size' };
  let target = fixedPath('settings-export.json');
  if (!target) {
    const res = await dialog.showSaveDialog(win, {
      title: t('Экспорт настроек'),
      defaultPath: path.join(app.getPath('documents'), 'stilus-settings.json'),
      filters: [{ name: t('Настройки Stilus'), extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    target = res.filePath;
  }
  try {
    writeJsonAtomic(target, json);
  } catch (err) {
    console.error('Экспорт настроек:', err.message);
    return { ok: false, error: err.message };
  }
  const sections = prefIdsInSettings(payload.settings);
  if (payload.theme) sections.push('theme');
  if (payload.appearance) sections.push('appearance');
  return { ok: true, path: target, sections };
});

ipcMain.handle('prefs:import', async () => {
  let source = fixedPath('settings-import.json');
  if (!source) {
    const res = await dialog.showOpenDialog(win, {
      title: t('Импорт настроек'),
      filters: [{ name: t('Настройки Stilus'), extensions: ['json'] }],
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    source = res.filePaths[0];
  }
  let raw;
  try {
    raw = await fsp.readFile(source, 'utf8');
  } catch (err) {
    return { ok: false, error: err.message };
  }
  if (raw.length > PREF_EXPORT_LIMIT) return { ok: false, error: 'size' };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'json' };
  }
  const result = importPrefs(data);
  return result.ok ? { ok: true, path: source, sections: result.sections, backup: result.backup } : result;
});

// ---------------------------------------------------------------- lifecycle

// Необработанная ошибка в главном процессе: состояние неизвестно, но работу
// пользователя выбрасывать нельзя. Пишем в журнал и один раз говорим человеку,
// что делать, вместо тихого падения окна.
let mainCrashReported = false;
process.on('uncaughtException', (err) => {
  logCrash('uncaughtException', (err && err.stack) || String(err));
  if (mainCrashReported) return;
  mainCrashReported = true;
  try {
    dialog.showErrorBox(
      APP_NAME,
      t('Внутренняя ошибка программы.') + '\n' +
      ((err && err.message) || String(err)) + '\n\n' +
      t('Сохраните карту и перезапустите Stilus. Подробности — в logs/crash.log.')
    );
  } catch {
    // если и диалог не открылся, остаётся журнал
  }
});
process.on('unhandledRejection', (reason) => {
  logCrash('unhandledRejection', (reason && reason.stack) || String(reason));
});

app.whenReady().then(() => {
  // вторичный экземпляр уже попросил quit — окно ему не нужно
  if (!isPrimaryInstance) return;
  // На Windows меню убрано: его команды живут в шапке и в горячих клавишах.
  // На macOS меню обязательно — там в нём живут стандартные роли приложения.
  uiLang = resolveUiLang(readSettings().lang);
  if (process.platform === 'darwin') buildMenu();
  else Menu.setApplicationMenu(null);
  installSamples();
  pendingMapPath = pendingMapPath || mapArgFrom(process.argv);
  createWindow();
  ensureDir(assetsDir());
  startAssetWatcher();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
