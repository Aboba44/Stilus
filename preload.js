'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  saveMap: (payload) => ipcRenderer.invoke('map:save', payload),
  openMap: () => ipcRenderer.invoke('map:open'),
  openMapPath: (file) => ipcRenderer.invoke('map:open-path', file),
  recentMaps: () => ipcRenderer.invoke('map:recent'),
  revealMap: () => ipcRenderer.invoke('map:reveal'),
  revealProject: () => ipcRenderer.invoke('map:reveal-project'),
  adopt: (file, dirty) => ipcRenderer.invoke('map:adopt', file, dirty),
  markDirty: (dirty) => ipcRenderer.invoke('map:mark-dirty', dirty),
  currentPath: () => ipcRenderer.invoke('map:current-path'),
  stashSketch: (payload) => ipcRenderer.invoke('map:sketch-stash', payload),
  returnToSketch: (id) => ipcRenderer.invoke('map:sketch-return', id),
  memory: () => ipcRenderer.invoke('app:memory'),
  confirmClose: () => ipcRenderer.invoke('map:confirm-close'),

  // Автосохранение и восстановление: копия живёт в userData и не трогает
  // файл пользователя, пока он сам не нажмёт «Сохранить».
  autosave: (payload) => ipcRenderer.invoke('map:autosave', payload),
  recoveryInfo: () => ipcRenderer.invoke('map:recovery-info'),
  recoveryLater: () => ipcRenderer.invoke('map:recovery-later'),
  recoveryOpen: () => ipcRenderer.invoke('map:recovery-open'),
  recoveryDrop: () => ipcRenderer.invoke('map:recovery-drop'),

  // Проект-чанки (бета): папка + уровни маски. Чанк читается синхронно:
  // ChunkDoc просит его прямо во время отрисовки тайла. В песочнице renderer
  // нет `fs`, поэтому чтение делает main, а preload только спрашивает.
  openProject: () => ipcRenderer.invoke('project:open'),
  createProject: (payload) => ipcRenderer.invoke('project:create', payload),
  createLargeProject: (payload) => ipcRenderer.invoke('project:create-large', payload),
  cancelLargeProject: () => ipcRenderer.invoke('project:cancel-large'),
  onProjectCreateProgress: (cb) => ipcRenderer.on('project-create-progress', (_e, payload) => cb(payload)),
  closeProject: () => ipcRenderer.invoke('project:close'),
  saveChunks: (chunks) => ipcRenderer.invoke('project:save-chunks', chunks),
  updateProjectMeta: (payload) => ipcRenderer.invoke('project:update-meta', payload),
  readChunk: (cx, cy, level) => ipcRenderer.sendSync('project:read-chunk', cx, cy, level),

  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  windowState: () => ipcRenderer.invoke('window:state'),

  deflate: (bytes) => ipcRenderer.invoke('codec:deflate', bytes),
  inflate: (base64) => ipcRenderer.invoke('codec:inflate', base64),

  exportPng: (payload) => ipcRenderer.invoke('png:export', payload),
  beginPngStream: (payload) => ipcRenderer.invoke('png:begin-stream', payload),
  writePngStream: (payload) => ipcRenderer.invoke('png:write-stream', payload),
  endPngStream: () => ipcRenderer.invoke('png:end-stream'),
  abortPngStream: () => ipcRenderer.invoke('png:abort-stream'),

  listAssets: () => ipcRenderer.invoke('assets:list'),
  scanAssets: () => ipcRenderer.invoke('assets:scan'),
  assetInfo: (rels) => ipcRenderer.invoke('assets:info', rels),
  readAssetBytes: (rel) => ipcRenderer.invoke('assets:bytes', rel),
  assetThumbGet: (rel) => ipcRenderer.invoke('assets:thumb-get', rel),
  assetThumbPut: (rel, bytes) => ipcRenderer.invoke('assets:thumb-put', rel, bytes),
  assetThumbClear: () => ipcRenderer.invoke('assets:thumb-clear'),
  assetCacheStats: () => ipcRenderer.invoke('assets:cache-stats'),
  getAssetMeta: () => ipcRenderer.invoke('assets:meta-get'),
  setAssetMeta: (changes) => ipcRenderer.invoke('assets:meta-set', changes),
  importAssets: (payload) => ipcRenderer.invoke('assets:import', payload),
  importAssetsDialog: () => ipcRenderer.invoke('assets:import-dialog'),
  renameAsset: (rel, name) => ipcRenderer.invoke('assets:rename', rel, name),
  deleteAsset: (rel) => ipcRenderer.invoke('assets:delete', rel),
  filePath: (file) => webUtils.getPathForFile(file),
  revealAsset: (rel) => ipcRenderer.invoke('assets:reveal', rel),
  revealAssets: () => ipcRenderer.invoke('assets:reveal'),
  chooseAssets: () => ipcRenderer.invoke('assets:choose'),
  readAsset: (file) => ipcRenderer.invoke('assets:read', file),
  onAssetsChanged: (cb) => {
    ipcRenderer.on('assets:changed', (_e, payload) => cb(payload));
  },
  chooseTexture: () => ipcRenderer.invoke('texture:choose'),
  listTextures: () => ipcRenderer.invoke('textures:list'),
  saveTexture: (payload) => ipcRenderer.invoke('textures:save', payload),
  deleteTexture: (id) => ipcRenderer.invoke('textures:delete', id),
  revealTextures: () => ipcRenderer.invoke('textures:reveal'),

  listFonts: () => ipcRenderer.invoke('fonts:list'),
  readFont: (file) => ipcRenderer.invoke('fonts:read', file),
  addFonts: () => ipcRenderer.invoke('fonts:add'),
  deleteFont: (file) => ipcRenderer.invoke('fonts:delete', file),
  revealFonts: () => ipcRenderer.invoke('fonts:reveal'),

  getTheme: () => ipcRenderer.invoke('theme:get'),
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  getAppearance: () => ipcRenderer.invoke('appearance:get'),
  setAppearance: (appearance) => ipcRenderer.invoke('appearance:set', appearance),

  getFavorites: () => ipcRenderer.invoke('settings:favorites'),
  setFavorites: (list) => ipcRenderer.invoke('settings:favorites:set', list),

  getNewMapOptions: () => ipcRenderer.invoke('settings:newmap'),
  setNewMapOptions: (options) => ipcRenderer.invoke('settings:newmap:set', options),

  // Свои типы мира: именованные наборы ползунков формы.
  getWorldTypes: () => ipcRenderer.invoke('settings:worldtypes'),
  setWorldTypes: (list) => ipcRenderer.invoke('settings:worldtypes:set', list),

  getHotkeys: () => ipcRenderer.invoke('settings:hotkeys'),
  setHotkeys: (map) => ipcRenderer.invoke('settings:hotkeys:set', map),

  // Мышь и жесты: колесо, скорость зума, кисть по Ctrl+колесу, панорама.
  getControls: () => ipcRenderer.invoke('settings:controls'),
  setControls: (controls) => ipcRenderer.invoke('settings:controls:set', controls),

  // Режим интерфейса (простой/полный) и масштаб оболочки.
  getUi: () => ipcRenderer.invoke('settings:ui'),
  setUi: (ui) => ipcRenderer.invoke('settings:ui:set', ui),
  setZoom: (factor) => ipcRenderer.invoke('window:zoom', factor),

  // Инструменты: кисти, перо границы, вода, болото, штамп, умолчания подписей.
  getTools: () => ipcRenderer.invoke('settings:tools'),
  setTools: (tools) => ipcRenderer.invoke('settings:tools:set', tools),

  // Библиотека ассетов: размер плитки, сортировка, кэш миниатюр.
  getAssetSettings: () => ipcRenderer.invoke('settings:assets'),
  setAssetSettings: (value) => ipcRenderer.invoke('settings:assets:set', value),

  // Вид карты — пресет видимости слоёв, настройка программы, а не карты.
  getMapView: () => ipcRenderer.invoke('settings:mapview'),
  setMapView: (view) => ipcRenderer.invoke('settings:mapview:set', view),

  // Язык интерфейса — настройка программы, как и клавиши: 'auto' | 'ru' | 'en'.
  getLang: () => ipcRenderer.invoke('settings:lang'),
  setLang: (value) => ipcRenderer.invoke('settings:lang:set', value),

  // Сброс к умолчаниям и перенос: реестр разделов — в renderer (`AF.Prefs`),
  // здесь только каналы. Сброс удаляет ключ/файл, а не пишет значение.
  prefsReset: (id) => ipcRenderer.invoke('prefs:reset', id),
  prefsResetAll: () => ipcRenderer.invoke('prefs:reset-all'),
  prefsExport: () => ipcRenderer.invoke('prefs:export'),
  prefsImport: () => ipcRenderer.invoke('prefs:import'),

  onMenu: (cb) => {
    ipcRenderer.on('menu:action', (_event, action) => cb(action));
  },
  onOpenFile: (cb) => {
    ipcRenderer.on('open-file', (_event, payload) => cb(payload));
    ipcRenderer.send('map:receiver-ready');
  },
  onWindowState: (cb) => {
    ipcRenderer.on('window:state-changed', (_event, state) => cb(state));
  }
});
