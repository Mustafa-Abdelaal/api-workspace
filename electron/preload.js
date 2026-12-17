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
  // A GET with a body, which fetch refuses: main sends it. `abortGetWithBody` cancels it.
  sendGetWithBody: (id, request) => ipcRenderer.invoke('http:get-with-body', id, request),
  abortGetWithBody: (id) => ipcRenderer.send('http:abort', id),
  // OAuth2 Authorization Code (ADR 026 §5): main opens the provider's sign-in in its own
  // window and resolves with the loopback redirect's query parameters.
  oauth2Authorize: (authUrl, redirectUri, purpose) => ipcRenderer.invoke('oauth2:authorize', authUrl, redirectUri, purpose),
})
