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

  getHotkeys: () => ipcRenderer.invoke('settings:hotkeys'),
  setHotkeys: (map) => ipcRenderer.invoke('settings:hotkeys:set', map),

  // Вид карты — пресет видимости слоёв, настройка программы, а не карты.
  getMapView: () => ipcRenderer.invoke('settings:mapview'),
  setMapView: (view) => ipcRenderer.invoke('settings:mapview:set', view),

  // Язык интерфейса — настройка программы, как и клавиши: 'auto' | 'ru' | 'en'.
  getLang: () => ipcRenderer.invoke('settings:lang'),
  setLang: (value) => ipcRenderer.invoke('settings:lang:set', value),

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
