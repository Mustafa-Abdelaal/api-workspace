'use strict'

const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')

// Accepted self-signed cert fingerprints (persisted per session only).
const acceptedCertFingerprints = new Set()

// ── Certificate error handling ────────────────────────────────────────────────
// Allows requests to internal/VPN hosts with self-signed TLS certs.
// The user is prompted once per unique fingerprint per session.
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
  if (acceptedCertFingerprints.has(certificate.fingerprint)) {
    event.preventDefault()
    callback(true)
    return
  }

  event.preventDefault()
  dialog
    .showMessageBox({
      type: 'warning',
      buttons: ['Accept', 'Reject'],
      defaultId: 1,
      cancelId: 1,
      title: 'Certificate Warning',
      message: `Untrusted certificate from:\n${certificate.issuerName || url}`,
      detail:
        `The server's TLS certificate could not be verified.\n\n` +
        `Host: ${new URL(url).hostname}\n` +
        `Error: ${error}\n\n` +
        `Accept only if you trust this server (e.g. local dev or VPN).`,
    })
    .then(({ response }) => {
      if (response === 0) {
        acceptedCertFingerprints.add(certificate.fingerprint)
        callback(true)
      } else {
        callback(false)
      }
    })
})

// ── Window creation ───────────────────────────────────────────────────────────

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // webSecurity must stay true — we only relax certificate checks above.
      // Requests to localhost APIs work because Electron's HTTP stack is not
      // subject to browser CORS restrictions when targeting non-localhost origins.
      webSecurity: true,
    },
  })

  const isDev = !app.isPackaged

  if (isDev) {
    // Dev: load from Vite dev server (run `npm run dev` in /frontend first)
    win.loadURL('http://localhost:5173').catch(() => {
      // Fallback if Vite isn't running yet
      win.loadURL('http://localhost:5174')
    })
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    // Prod: load bundled frontend (built by `npm run build` in /frontend)
    win.loadFile(path.join(__dirname, '../frontend/dist/index.html'))
  }

  return win
}

// ── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    // macOS: re-create window when dock icon is clicked and no windows are open
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  // On macOS apps stay in the menu bar after closing all windows
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// IPC: renderer can request cert acceptance for a specific fingerprint
ipcMain.on('accept-certificate', (_event, fingerprint) => {
  if (typeof fingerprint === 'string' && fingerprint.length > 0) {
    acceptedCertFingerprints.add(fingerprint)
  }
})
