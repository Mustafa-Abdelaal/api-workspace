// Chromium 156 (Electron 45.8) loading the probe page from a non-loopback https origin. PERM=allow|deny.
const { app, BrowserWindow, session } = require('electron')
const mode = process.env.PERM || 'deny'
app.on('certificate-error', (e, wc, url, err, cert, cb) => { e.preventDefault(); cb(true) }) // lab self-signed page cert only
app.commandLine.appendSwitch('no-proxy-server') // lab: only local addresses are loaded
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => { console.log('PERMISSION_REQUEST', perm, JSON.stringify(details.requestingUrl || '')); cb(mode === 'allow') })
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => { console.log('PERMISSION_CHECK', perm, origin); return mode === 'allow' })
  const w = new BrowserWindow({ show: true })
  w.webContents.on('console-message', (e) => console.log('console', e.message || ''))
  w.loadURL('https://192.0.2.2:8443/?auto&engine=electron-45.8-chromium-156-perm-' + mode)
  w.webContents.on('did-finish-load', () => console.log('LOADED', w.webContents.getURL())); w.webContents.on('did-fail-load', (e, c, d) => console.log('FAIL', c, d))
  setTimeout(async () => { for (const x of BrowserWindow.getAllWindows()) console.log('WIN', x.webContents.getURL(), JSON.stringify(await x.webContents.executeJavaScript('document.documentElement.outerHTML.slice(0,600) + " LOG=" + (window.log ? log.textContent : "none")').catch(e=>String(e)))); app.quit() }, 75000)
})
