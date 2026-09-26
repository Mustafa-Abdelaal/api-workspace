'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// Expose only safe platform info to the renderer.
// No Node APIs, no IPC channels beyond what's listed here.
contextBridge.exposeInMainWorld('electronAPI', {
  versions: {
    node: process.versions.node,
    chrome: process.versions.chrome,
    electron: process.versions.electron,
  },
  isDesktop: true,
  // Allow renderer to request certificate error decisions from main
  onCertificateError: (callback) => ipcRenderer.on('certificate-error', callback),
  acceptCertificate: (fingerprint) => ipcRenderer.send('accept-certificate', fingerprint),
  // Desktop Cmd+W / Ctrl+W: main intercepts the native shortcut and relays it
  // here so the renderer can close the active tab instead of the window.
  onCloseActiveTab: (callback) => ipcRenderer.on('close-active-tab', callback),
  removeCloseActiveTab: (callback) => ipcRenderer.removeListener('close-active-tab', callback),
  // OAuth2 Authorization Code (ADR 026 §5): main opens the provider's sign-in in its own
  // window and resolves with the loopback redirect's query parameters.
  oauth2Authorize: (authUrl, redirectUri) => ipcRenderer.invoke('oauth2:authorize', authUrl, redirectUri),
})
