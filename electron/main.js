'use strict'

const { app, BrowserWindow, ipcMain, dialog, session, shell } = require('electron')
const path = require('path')
const { pathToFileURL } = require('url')
const { sendGetWithBody } = require('./httpGet')

// Accepted self-signed cert fingerprints (persisted per session only).
const acceptedCertFingerprints = new Set()

// ── Certificate error handling ────────────────────────────────────────────────
// Allows requests to internal/VPN hosts with self-signed TLS certs.
// The user is prompted once per unique fingerprint per session. Only that prompt adds a
// fingerprint: the page has no way to.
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

const DEV_URLS = ['http://localhost:5173', 'http://localhost:5174']
const APP_FILE = path.join(__dirname, 'frontend/dist/index.html')

// The one window showing the app itself (never a sign-in window). Only it gets the CORS
// passthrough and the permissions below.
let mainWindow = null

function isMainWindow(webContentsId) {
  return mainWindow !== null && !mainWindow.isDestroyed() && mainWindow.webContents.id === webContentsId
}

// A request the app's own page made. A frame embedded in it shares the window's id, so the
// request must also come from the top frame.
function isAppRequest({ webContentsId, frame }) {
  return isMainWindow(webContentsId) && Boolean(frame) && frame.parent === null
}

function parseUrl(url) {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

// Chromium and Node percent-encode different characters (`[` and `]`), so paths are compared decoded.
function decodedPath(url) {
  try {
    return decodeURIComponent(url.pathname)
  } catch {
    return null
  }
}

const APP_PATHNAME = decodeURIComponent(pathToFileURL(APP_FILE).pathname)

// Where the main window may navigate by itself: the app's own page (a reload), nothing else.
function isAppPage(url) {
  const target = parseUrl(url)
  if (!target) return false
  if (!app.isPackaged) return DEV_URLS.includes(target.origin)
  return target.protocol === 'file:' && target.host === '' && decodedPath(target) === APP_PATHNAME
}

// A link (e.g. in an endpoint description, which anyone who syncs a contract can write) opens
// in the system browser, never in a window of this app. Same schemes as the frontend's
// inlineMarkdown.ts; any other could start a program or open a local file.
function openInSystemBrowser(url) {
  const target = parseUrl(url)
  if (!target || !['http:', 'https:', 'mailto:'].includes(target.protocol)) return
  shell.openExternal(target.href).catch(() => {})
}

// A page that isn't the app must never load in the main window: it would get the preload bridge.
function lockDownNavigation(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openInSystemBrowser(url)
    return { action: 'deny' }
  })
  const keepOnApp = (details) => {
    if (!isAppPage(details.url)) details.preventDefault()
  }
  win.webContents.on('will-navigate', keepOnApp)
  win.webContents.on('will-redirect', keepOnApp)
}

// Electron grants every permission by default. The app needs two things: writing to the
// clipboard (the copy buttons), and sending to local and private addresses, which Chromium
// may ask about under any of the three network names.
const APP_PERMISSIONS = new Set([
  'clipboard-sanitized-write',
  'local-network',
  'local-network-access',
  'loopback-network',
])

function lockDownPermissions() {
  const allowed = (webContents, permission) =>
    webContents !== null && isMainWindow(webContents.id) && APP_PERMISSIONS.has(permission)
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) =>
    callback(allowed(webContents, permission))
  )
  session.defaultSession.setPermissionCheckHandler(allowed)
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    icon: path.join(__dirname, 'resources/icon.png'),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // webSecurity must stay true — CORS is handled by
      // installCorsHeaders() via session.webRequest, not by disabling security.
      webSecurity: true,
    },
  })

  mainWindow = win
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })
  lockDownNavigation(win)

  const isDev = !app.isPackaged

  if (isDev) {
    // Dev: load from Vite dev server (`docker compose up -d frontend` first)
    win.loadURL(DEV_URLS[0]).catch(() => {
      // Fallback if Vite isn't running yet
      win.loadURL(DEV_URLS[1])
    })
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    // Prod: load bundled frontend (built by `npm run build` in /frontend)
    win.loadFile(APP_FILE)
  }

  // Swallow Cmd+W (macOS) / Ctrl+W (Win/Linux) before the native "Close
  // Window" menu item fires, so the window can't be closed by accident. It
  // does nothing else: closing a tab is Alt+W, the same key as on the web.
  win.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      input.key.toLowerCase() === 'w' &&
      (input.meta || input.control) &&
      !input.shift &&
      !input.alt
    ) {
      event.preventDefault()
    }
  })

  return win
}

// ── App lifecycle ─────────────────────────────────────────────────────────────

// ── CORS passthrough ────────────────────────────────────────────────────────────
// In production the renderer loads from file://, so outbound fetch requests
// carry Origin: null. The backend CORS allow-list doesn't include null, which
// causes every API call to fail. Beyond the bundled backend, any third-party
// API the user points Postboy at is unlikely to have localhost:5174 (or
// Origin: null) in its own CORS allow-list either — desktop tools like Postman
// don't hit this wall because they aren't running inside a browser sandbox.
// We intercept responses to the app page's own requests and inject the required
// CORS headers — only when the target didn't already send its own policy — so the
// renderer accepts them. Any other page or frame keeps the browser's CORS rules.
// This runs only inside the desktop process; the backend and the target API are
// never modified.
// Preflight (OPTIONS) requests carry the renderer's actual requested headers/
// method in Access-Control-Request-Headers / -Method. Chromium checks the
// preflight response's Access-Control-Allow-Headers/-Methods against those
// exact values — a static allowlist (e.g. just Content-Type/Authorization)
// fails for any request using a header or verb outside that list. We stash
// the requested values per request id in onBeforeSendHeaders and reflect them
// back in onHeadersReceived so any header/method the user's request actually
// sends is always permitted.
const pendingPreflightRequests = new Map()

function installCorsHeaders() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['<all_urls>'] },
    (details, callback) => {
      if (!isAppRequest(details)) return callback({})
      const requestedHeaders = details.requestHeaders['Access-Control-Request-Headers']
      const requestedMethod = details.requestHeaders['Access-Control-Request-Method']
      if (requestedHeaders || requestedMethod) {
        pendingPreflightRequests.set(details.id, { requestedHeaders, requestedMethod })
      }
      callback({ requestHeaders: details.requestHeaders })
    }
  )

  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['<all_urls>'] },
    (details, callback) => {
      if (!isAppRequest(details)) return callback({})
      const headers = { ...details.responseHeaders }
      const preflight = pendingPreflightRequests.get(details.id)
      pendingPreflightRequests.delete(details.id)

      // HTTP header names are case-insensitive, but object keys aren't — the
      // origin server's casing (e.g. Laravel's `Access-Control-Allow-Origin`)
      // survives in `details.responseHeaders`, so a lowercase-only lookup here
      // never matches it and injects a second, differently-cased header on
      // every response, causing Chromium to see duplicate values.
      const existingKey = (name) =>
        Object.keys(headers).find((k) => k.toLowerCase() === name)

      // Only inject when the header is absent — don't override an explicit value.
      if (!existingKey('access-control-allow-origin')) {
        headers['access-control-allow-origin'] = ['*']
      }
      if (!existingKey('access-control-allow-credentials')) {
        headers['access-control-allow-credentials'] = ['true']
      }
      if (!existingKey('access-control-allow-headers')) {
        headers['access-control-allow-headers'] = [
          preflight?.requestedHeaders || 'Content-Type, Authorization, X-Requested-With',
        ]
      }
      if (!existingKey('access-control-allow-methods')) {
        headers['access-control-allow-methods'] = [
          preflight?.requestedMethod || 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        ]
      }
      // The page loads from file://, so every target is cross-origin and the browser hides the
      // response-time phases (DNS / Connect / TLS / Wait / Download) without this header.
      if (!existingKey('timing-allow-origin')) {
        headers['timing-allow-origin'] = ['*']
      }

      callback({ responseHeaders: headers })
    }
  )
}

app.whenReady().then(() => {
  installCorsHeaders()
  lockDownPermissions()
  lockDownOAuth2Session()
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

// ── GET with a body ───────────────────────────────────────────────────────────
// The renderer's fetch refuses one, so it is sent from here (httpGet.js). Keyed by sender
// and the renderer's own request id, so Stop and the send timeout can cancel it.
const pendingGets = new Map()

ipcMain.handle('http:get-with-body', async (event, id, request) => {
  const key = `${event.sender.id}:${id}`
  const controller = new AbortController()
  pendingGets.set(key, controller)
  try {
    return await sendGetWithBody(request, controller.signal)
  } finally {
    pendingGets.delete(key)
  }
})

ipcMain.on('http:abort', (event, id) => {
  pendingGets.get(`${event.sender.id}:${id}`)?.abort()
})

// ── OAuth2 sign-in window ─────────────────────────────────────────────────────
// ADR 026 §5. The app loads from file:// in production, so a provider can't redirect back
// to it. Instead the renderer registers the RFC 8252 loopback URI http://127.0.0.1/oauth2/callback
// and main opens the authorize URL in a child window. Nothing listens on the loopback
// address: the redirect is caught in will-redirect/will-navigate and cancelled before it's
// made. The window has its own persistent partition (the provider's sign-in cookies survive
// between flows but never mix with the app's session), no preload and no Node integration.
const OAUTH2_PARTITION = 'persist:oauth2'
// Login with iSupply (ADR 040 §9): Postboy's own sign-in cookies stay apart from the
// cookies of the target APIs' OAuth2 providers.
const IAM_PARTITION = 'persist:iam'
const OAUTH2_REDIRECT_URI = 'http://127.0.0.1/oauth2/callback'
let activeOAuth2Window = null

// The sign-in window loads whatever auth URL a project editor saved. Electron grants every
// permission request by default, so the partition refuses them all: a sign-in page has no
// use for the camera, microphone, geolocation, notifications or the clipboard.
function lockDownOAuth2Session() {
  for (const partition of [OAUTH2_PARTITION, IAM_PARTITION]) {
    const signInSession = session.fromPartition(partition)
    signInSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
    signInSession.setPermissionCheckHandler(() => false)
  }
}

function isRedirectTo(url, redirectUri) {
  try {
    const target = new URL(url)
    const expected = new URL(redirectUri)
    return target.origin === expected.origin && target.pathname === expected.pathname
  } catch {
    return false
  }
}

ipcMain.handle('oauth2:authorize', (event, authUrl, redirectUri, purpose) => {
  let parsed
  try {
    parsed = new URL(authUrl)
  } catch {
    return { state: null, code: null, error: 'invalid_request', error_description: 'The auth URL is not a valid URL' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { state: null, code: null, error: 'invalid_request', error_description: 'The auth URL must be http(s)' }
  }
  // Only the loopback URI this build registers — the renderer can't point the intercept
  // anywhere else.
  if (redirectUri !== OAUTH2_REDIRECT_URI) {
    return { state: null, code: null, error: 'invalid_request', error_description: 'Unexpected redirect URI' }
  }

  // One flow at a time: a new one closes a sign-in window still open (which resolves the
  // earlier call as cancelled).
  if (activeOAuth2Window && !activeOAuth2Window.isDestroyed()) activeOAuth2Window.close()

  return new Promise((resolve) => {
    const win = new BrowserWindow({
      parent: BrowserWindow.fromWebContents(event.sender) ?? undefined,
      width: 520,
      height: 700,
      title: 'Sign in',
      autoHideMenuBar: true,
      webPreferences: {
        // The renderer names a purpose, never a partition.
        partition: purpose === 'iam' ? IAM_PARTITION : OAUTH2_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    activeOAuth2Window = win
    let settled = false

    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
      if (!win.isDestroyed()) win.close()
    }

    const intercept = (details) => {
      if (!isRedirectTo(details.url, redirectUri)) return
      details.preventDefault()
      const { searchParams } = new URL(details.url)
      finish({
        state: searchParams.get('state'),
        code: searchParams.get('code'),
        error: searchParams.get('error'),
        error_description: searchParams.get('error_description'),
      })
    }
    win.webContents.on('will-redirect', intercept)
    win.webContents.on('will-navigate', intercept)
    // A provider page can't open further windows (help links, pop-outs): the sign-in window
    // stays the only one, and it stays in the oauth2 partition.
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.on('closed', () => {
      if (activeOAuth2Window === win) activeOAuth2Window = null
      finish({ cancelled: true })
    })

    // Rejects with ERR_ABORTED once the redirect is cancelled — that's the success path.
    win.loadURL(authUrl).catch(() => {})
  })
})
