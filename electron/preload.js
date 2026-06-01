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
})
