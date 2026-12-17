// U4 lab driver: Electron 45.8.0 (the desktop app's own version) runs page.html's race() in each case.
// usage: node server.mjs &  then  xvfb-run -a electron --no-sandbox main.cjs > results.jsonl
const { app, BrowserWindow, session } = require('electron')
app.commandLine.appendSwitch('ignore-certificate-errors') // lab's self-signed certificate
const K = +(process.env.K || 5), HOLD = +(process.env.HOLD || 150)
const MODE = process.env.MODE || 'get'
const NS = (process.env.NS || '20,50').split(',').map(Number)
const cases = [
  { name: 'same-origin h1.1 (web build relay call today)', page: 'http://127.0.0.1:8080', target: 'http://127.0.0.1:8080' },
  { name: 'same-origin h2 (relay origin with http2 on)', page: 'https://localhost:8443', target: 'https://localhost:8443' },
  { name: 'cross-origin h1.1, no Timing-Allow-Origin', page: 'http://127.0.0.1:8080', target: 'http://127.0.0.2:9080' },
  { name: 'cross-origin h1.1, target sends Timing-Allow-Origin', page: 'http://127.0.0.1:8080', target: 'http://127.0.0.2:9080', tao: true },
  { name: 'cross-origin h1.1, TAO injected by webRequest (Postboy desktop main.js)', page: 'http://127.0.0.1:8080', target: 'http://127.0.0.2:9080', inject: true },
]
app.on('window-all-closed', () => {})
process.on('unhandledRejection', (e) => { console.error('ERR', e && e.stack || e); app.quit() })
app.whenReady().then(async () => {
  let inject = false
  // Same shape as electron/main.js installCorsHeaders(): add timing-allow-origin when the response lacks it.
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    const headers = details.responseHeaders
    if (inject && details.url.includes(':9080') && !Object.keys(headers).some((k) => k.toLowerCase() === 'timing-allow-origin')) headers['timing-allow-origin'] = ['*']
    cb({ responseHeaders: headers })
  })
  for (const c of (process.env.CASES ? process.env.CASES.split(',').map((i) => cases[+i]) : cases)) {
    inject = !!c.inject
    for (const n of NS) {
      for (let k = 0; k < K; k++) {
        const win = new BrowserWindow({ show: false })
        await win.loadURL(c.page + '/page.html')
        if (c.tao) await win.webContents.executeJavaScript('window.TAO = true')
        if (process.env.CC) await win.webContents.executeJavaScript('window.CC = true')
        if (process.env.AUTH) await win.webContents.executeJavaScript('window.AUTH = true')
        await win.webContents.executeJavaScript(`window.MODE = ${JSON.stringify(MODE)}`)
        const run = `${n}-${k}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const r = await win.webContents.executeJavaScript(`race(${JSON.stringify(c.target)}, ${n}, '${run}', ${HOLD})`)
        win.destroy()
        console.log(JSON.stringify({ case: c.name, mode: MODE, laravelCacheControl: !!process.env.CC, authorization: !!process.env.AUTH, k, hold: HOLD, chromium: process.versions.chrome, electron: process.versions.electron, ...r }))
      }
    }
  }
  app.quit()
})
