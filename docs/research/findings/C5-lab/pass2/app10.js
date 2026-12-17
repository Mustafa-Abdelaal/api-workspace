// E10: Chromium feature params instead of the switch: HappyEyeballsV3 (the new HttpStreamPool) with
// max_stream_per_group raised. Unsupported territory: disabled-by-default feature.
'use strict'
const { app, BrowserWindow } = require('electron'); const path = require('path')
if (process.env.FEAT) app.commandLine.appendSwitch('enable-features', process.env.FEAT)
const get = async (p) => (await fetch('http://127.0.0.1:18090' + p)).text()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: true, webPreferences: { contextIsolation: true, sandbox: true } })
  await win.loadFile(path.join(__dirname, 'page3.html'))
  for (const n of (process.env.NS || '50,200').split(',').map(Number)) {
    await get('/reset')
    const r = await win.webContents.executeJavaScript(`burst('http://127.0.0.1:18090/d?ms=500', ${n}, 'get').then(x=>x, e=>({err:String(e)}))`)
    const st = JSON.parse(await get('/stats'))
    console.log(JSON.stringify({ test: 'feature-params', features: process.env.FEAT || '', sender: 'page fetch', n, wallMs: Math.round(r.wall), err: r.err, serverPeakInflight: st.peak, conns: st.conns }))
  }
  app.quit()
})
