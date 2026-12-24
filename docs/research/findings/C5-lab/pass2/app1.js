// E1: the switch with the app's real webRequest CORS handlers (copied from electron/main.js),
// page loaded from file:// as in production. Measures preflights and main-process cost.
'use strict'
const { app, BrowserWindow, session } = require('electron')
const { monitorEventLoopDelay, performance } = require('perf_hooks')
const path = require('path')
if (process.env.ICL) app.commandLine.appendSwitch('ignore-connections-limit', process.env.ICL)
const BASE = process.env.BASE || 'http://127.0.0.1:18090'
const pending = new Map()
function installCorsHeaders() { // verbatim logic from electron/main.js installCorsHeaders()
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, (d, cb) => {
    const rh = d.requestHeaders['Access-Control-Request-Headers'], rm = d.requestHeaders['Access-Control-Request-Method']
    if (rh || rm) pending.set(d.id, { requestedHeaders: rh, requestedMethod: rm })
    cb({ requestHeaders: d.requestHeaders })
  })
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (d, cb) => {
    const headers = { ...d.responseHeaders }; const p = pending.get(d.id); pending.delete(d.id)
    const k = (n) => Object.keys(headers).find((x) => x.toLowerCase() === n)
    if (!k('access-control-allow-origin')) headers['access-control-allow-origin'] = ['*']
    if (!k('access-control-allow-credentials')) headers['access-control-allow-credentials'] = ['true']
    if (!k('access-control-allow-headers')) headers['access-control-allow-headers'] = [p?.requestedHeaders || 'Content-Type, Authorization, X-Requested-With']
    if (!k('access-control-allow-methods')) headers['access-control-allow-methods'] = [p?.requestedMethod || 'GET, POST, PUT, PATCH, DELETE, OPTIONS']
    if (!k('timing-allow-origin')) headers['timing-allow-origin'] = ['*']
    cb({ responseHeaders: headers })
  })
}
const get = async (p) => (await fetch(BASE + p)).text()
app.whenReady().then(async () => {
  if (process.env.HANDLERS === '1') installCorsHeaders()
  const win = new BrowserWindow({ show: true, width: 400, height: 200, webPreferences: { contextIsolation: true, sandbox: true } })
  await win.loadFile(path.join(__dirname, 'page3.html'))
  await new Promise(r => setTimeout(r, 800))
  for (const kind of ['get', 'post-json']) for (const n of (process.env.NS || '50,200').split(',').map(Number)) for (let rep = 0; rep < (+process.env.REPS || 3); rep++) {
    await get('/reset'); await win.webContents.executeJavaScript('resetGaps()')
    const h = monitorEventLoopDelay({ resolution: 1 }); h.enable()
    const r = await win.webContents.executeJavaScript(`burst(${JSON.stringify(BASE + '/d?ms=500')}, ${n}, '${kind}')`)
    h.disable()
    const st = JSON.parse(await get('/stats')); const g = await win.webContents.executeJavaScript('gapStats()')
    console.log(JSON.stringify({ test: 'switch-with-app-handlers', icl: process.env.ICL || '', handlers: process.env.HANDLERS === '1', kind, n, rep, wallMs: Math.round(r.wall), serverPeakInflight: st.peak, arrivalSpreadMs: +st.spreadMs.toFixed(1), optionsSeen: st.options, conns: st.conns, mainLoopDelayMaxMs: +(h.max / 1e6).toFixed(1), mainLoopDelayP99Ms: +(h.percentile(99) / 1e6).toFixed(1), frameGapMaxMs: g.max }))
    await new Promise(r => setTimeout(r, 6000)) // let the 5 s preflight cache expire between runs
  }
  app.quit()
})
