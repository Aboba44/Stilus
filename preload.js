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

  deflate: (bytes) => ipcRenderer.invoke('codec:deflate', bytes),
  inflate: (base64) => ipcRenderer.invoke('codec:inflate', base64),

  exportPng: (payload) => ipcRenderer.invoke('png:export', payload),

  listAssets: () => ipcRenderer.invoke('assets:list'),
  revealAssets: () => ipcRenderer.invoke('assets:reveal'),
  chooseAssets: () => ipcRenderer.invoke('assets:choose'),
  readAsset: (file) => ipcRenderer.invoke('assets:read', file),

  getFavorites: () => ipcRenderer.invoke('settings:favorites'),
  setFavorites: (list) => ipcRenderer.invoke('settings:favorites:set', list),

  onMenu: (cb) => {
    ipcRenderer.on('menu:action', (_event, action) => cb(action));
  },
  onOpenFile: (cb) => {
    ipcRenderer.on('open-file', (_event, payload) => cb(payload));
  }
});
