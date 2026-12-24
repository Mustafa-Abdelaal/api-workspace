// E3c: Resource Timing detail from a file:// page vs an http page, plain-http and https targets.
'use strict'
const { app, BrowserWindow, session } = require('electron')
const http = require('http'), fs = require('fs'), path = require('path')
const page = fs.readFileSync(path.join(__dirname, 'page3.html'))
app.whenReady().then(async () => {
  session.defaultSession.setCertificateVerifyProc((_r, cb) => cb(0)) // lab only
  await new Promise(ok => http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(page) }).listen(18099, '127.0.0.1', ok))
  for (const origin of ['file', 'http://127.0.0.1:18099/']) for (const target of ['http://127.0.0.1:18090', 'https://127.0.0.1:18501']) {
    const win = new BrowserWindow({ show: true, webPreferences: { contextIsolation: true, sandbox: true } })
    try { if (origin === 'file') await win.loadFile(path.join(__dirname, 'page3.html')); else await win.loadURL(origin) } catch (x) { await new Promise(r => setTimeout(r, 500)); if (origin === 'file') await win.loadFile(path.join(__dirname, 'page3.html')); else await win.loadURL(origin) }
    let e; try { e = await win.webContents.executeJavaScript(`(async () => { const r = await fetch('${target}/d?ms=50&size=1000&o=${encodeURIComponent(origin)}'); await r.arrayBuffer(); await new Promise(r => setTimeout(r, 50)); const e = performance.getEntriesByType('resource').pop(); return { requestStart: e.requestStart, responseStart: e.responseStart, connectStart: e.connectStart, secureConnectionStart: e.secureConnectionStart, transferSize: e.transferSize, nextHopProtocol: e.nextHopProtocol, origin: location.origin } })()`) } catch (x) { e = { err: String(x) } }
    console.log(JSON.stringify({ test: 'resource-timing-detail', pageOrigin: origin, target, detailVisible: e.requestStart > 0, ...e }))
    await new Promise(r => setTimeout(r, 300))
  }
  app.quit()
})
