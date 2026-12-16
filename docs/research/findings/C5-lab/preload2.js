const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('bridge', {
  onBlob: (cb) => ipcRenderer.on('blob', (_e, v) => cb(v)),
  ack: (info) => ipcRenderer.send('ack', info),
})
// Forward a MessagePort from main straight into the page (the documented pattern).
ipcRenderer.on('port', (e) => window.postMessage('sender-port', '*', e.ports))
