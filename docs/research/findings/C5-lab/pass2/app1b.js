// E1b: does the page send CORS preflights to the target? file:// page (production) vs http page (dev mode).
'use strict'
const { app, BrowserWindow } = require('electron')
const http = require('http'), fs = require('fs'), path = require('path')
const BASE = 'http://127.0.0.1:18090'
const get = async (p) => (await fetch(BASE + p)).text()
const page = fs.readFileSync(path.join(__dirname, 'page3.html'))
app.whenReady().then(async () => {
  await new Promise(ok => http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(page) }).listen(18099, '127.0.0.1', ok))
  for (const origin of ['http://127.0.0.1:18099/', 'file']) {
    const win = new BrowserWindow({ show: true, webPreferences: { contextIsolation: true, sandbox: true } })
    try { if (origin === 'file') await win.loadFile(path.join(__dirname, 'page3.html')); else await win.loadURL(origin) } catch (e) { console.log(JSON.stringify({ loadError: String(e) })); continue }
    await new Promise(r => setTimeout(r, 500))
    for (const kind of ['get', 'post-json']) {
      await get('/reset')
      const r = await win.webContents.executeJavaScript(`burst(${JSON.stringify(BASE + '/d?ms=10')}, 20, '${kind}').then(x=>x, e=>({err:String(e)}))`)
      const st = JSON.parse(await get('/stats'))
      console.log(JSON.stringify({ test: 'preflight', pageOrigin: origin, kind, n: 20, ok: !r.err, err: r.err, requestsSeen: st.count, optionsSeen: st.options }))
      await new Promise(r => setTimeout(r, 5500))
    }
  }
  app.quit()
})
