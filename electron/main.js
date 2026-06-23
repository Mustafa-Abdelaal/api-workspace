'use strict'

const { app, BrowserWindow, ipcMain, dialog, session } = require('electron')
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
      // webSecurity must stay true — CORS for localhost is handled by
      // installLocalhostCorsHeaders() via session.webRequest, not by disabling security.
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
    win.loadFile(path.join(__dirname, 'frontend/dist/index.html'))
  }

  // Intercept Cmd+W (macOS) / Ctrl+W (Win/Linux) before the native "Close
  // Window" menu item fires. Sends an IPC message to the renderer so the
  // React layer closes the active tab instead of the window.
  win.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      input.key.toLowerCase() === 'w' &&
      (input.meta || input.control) &&
      !input.shift &&
      !input.alt
    ) {
      event.preventDefault()
      win.webContents.send('close-active-tab')
    }
  })

  return win
}

// ── App lifecycle ─────────────────────────────────────────────────────────────

// ── Localhost CORS passthrough ────────────────────────────────────────────────
// In production the renderer loads from file://, so outbound fetch requests
// carry Origin: null.  The backend CORS allow-list doesn't include null, which
// causes every API call to fail.  We intercept responses from localhost /
// 127.0.0.1 and inject the required CORS headers so the renderer accepts them.
// This runs only inside the desktop process — the backend is never modified.
function installLocalhostCorsHeaders() {
  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['http://localhost/*', 'http://127.0.0.1/*', 'https://localhost/*', 'https://127.0.0.1/*'] },
    (details, callback) => {
      const headers = { ...details.responseHeaders }

      // Only inject when the header is absent — don't override an explicit value.
      if (!headers['access-control-allow-origin']) {
        headers['access-control-allow-origin'] = ['*']
      }
      if (!headers['access-control-allow-credentials']) {
        headers['access-control-allow-credentials'] = ['true']
      }
      if (!headers['access-control-allow-headers']) {
        headers['access-control-allow-headers'] = ['Content-Type, Authorization, X-Requested-With']
      }

      callback({ responseHeaders: headers })
    }
  )
}

app.whenReady().then(() => {
  installLocalhostCorsHeaders()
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
