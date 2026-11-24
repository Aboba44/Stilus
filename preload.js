'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  saveMap: (payload) => ipcRenderer.invoke('map:save', payload),
  openMap: () => ipcRenderer.invoke('map:open'),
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

  onMenu: (cb) => {
    ipcRenderer.on('menu:action', (_event, action) => cb(action));
  }
});
