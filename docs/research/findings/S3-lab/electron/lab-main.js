// Wrapper: loads Postboy's electron/main.js unchanged (copied into ./app, sha256 checked),
// adds only observers, then clicks a link in the stand-in app the way a user would.
const { app, BrowserWindow, clipboard } = require('electron')
const fs = require('fs')
const out = process.env.OUT || 'results.jsonl'
const log = (o) => fs.appendFileSync(out, JSON.stringify({ src: 'main-observer', ...o }) + '\n')
require('./app/main.js')
const MODE = process.env.MODE || 'markdown'
app.on('certificate-error', (_e, _wc, url, error, cert) => log({ event: 'certificate-error', url, error, fingerprint: cert.fingerprint }))
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('did-finish-load', () => {
    const p = win.webContents.getLastWebPreferences() || {}
    log({ event: 'window', url: win.webContents.getURL(), preload: p.preload || null, sandbox: p.sandbox, contextIsolation: p.contextIsolation, nodeIntegration: p.nodeIntegration, partition: win.webContents.session.getStoragePath ? (win.webContents.session === require('electron').session.defaultSession ? 'default' : 'other') : '?' })
  })
})
app.whenReady().then(() => {
  log({ event: 'start', mode: MODE, electron: process.versions.electron, chrome: process.versions.chrome })
  clipboard.writeText('CLIPBOARD-SECRET-FROM-USER')
  setTimeout(() => {
    const win = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith('http://localhost:5173'))
    if (!win) { log({ event: 'no-app-window' }); return }
    const url = 'http://127.0.0.1:18100/evil.html?via='
    const js = {
      markdown: "document.getElementById('md').click()",
      plain: "document.getElementById('plain').click()",
      windowopen: `window.open('${url}window.open')`,
      navigate: `location.href='${url}navigate-main-window'`,
      navigatenocert: `location.href='${url}navigate-main-window-control&cert=skip'`,
      nocert: "document.getElementById('md').href += '&cert=skip'; document.getElementById('md').click()",
    }[MODE]
    win.webContents.executeJavaScript(js, true).catch(e => log({ event: 'exec-error', err: String(e) }))
  }, 2500)
  setTimeout(() => { log({ event: 'end' }); app.exit(0) }, Number(process.env.WAIT || 22000))
})
