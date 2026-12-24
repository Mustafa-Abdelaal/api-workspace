// E6b: Chromium against an HTTP/2 target that allows only 100 concurrent streams (nginx's default is 128).
'use strict'
const { app, BrowserWindow, session } = require('electron')
const path = require('path')
if (process.env.ICL) app.commandLine.appendSwitch('ignore-connections-limit', process.env.ICL)
const stats = async () => JSON.parse(await (await fetch('http://127.0.0.1:18090/stats')).text())
const reset = async () => (await fetch('http://127.0.0.1:18090/reset')).text()
app.whenReady().then(async () => {
  session.defaultSession.setCertificateVerifyProc((_req, cb) => cb(0)) // lab only
  const win = new BrowserWindow({ show: true, webPreferences: { contextIsolation: true, sandbox: true } })
  await win.loadFile(path.join(__dirname, 'page3.html'))
  for (const n of [200, 500]) {
    await session.defaultSession.closeAllConnections(); await reset()
    const r = await win.webContents.executeJavaScript(`burst('https://127.0.0.1:18453/d?ms=500', ${n}, 'get')`)
    const st = await stats()
    console.log(JSON.stringify({ test: 'chromium-h2-stream-limit', icl: process.env.ICL || '', serverMaxStreams: 100, sender: 'page fetch', n, wallMs: Math.round(r.wall), serverPeakInflight: st.peak, conns: st.conns }))
  }
  app.quit()
})
