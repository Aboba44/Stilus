'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  saveMap: (payload) => ipcRenderer.invoke('map:save', payload),
  openMap: () => ipcRenderer.invoke('map:open'),
  openMapPath: (file) => ipcRenderer.invoke('map:open-path', file),
  adopt: (file) => ipcRenderer.invoke('map:adopt', file),
  markDirty: (dirty) => ipcRenderer.invoke('map:mark-dirty', dirty),
  currentPath: () => ipcRenderer.invoke('map:current-path'),
  memory: () => ipcRenderer.invoke('app:memory'),
  confirmClose: () => ipcRenderer.invoke('map:confirm-close'),

  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  windowState: () => ipcRenderer.invoke('window:state'),

  deflate: (bytes) => ipcRenderer.invoke('codec:deflate', bytes),
  inflate: (base64) => ipcRenderer.invoke('codec:inflate', base64),

  exportPng: (payload) => ipcRenderer.invoke('png:export', payload),

  listAssets: () => ipcRenderer.invoke('assets:list'),
  revealAssets: () => ipcRenderer.invoke('assets:reveal'),
  chooseAssets: () => ipcRenderer.invoke('assets:choose'),
  readAsset: (file) => ipcRenderer.invoke('assets:read', file),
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
  },
  onWindowState: (cb) => {
    ipcRenderer.on('window:state-changed', (_event, state) => cb(state));
  }
});
