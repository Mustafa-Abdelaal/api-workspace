// E6: Chromium senders over TLS: page fetch (renderer) and net.fetch in a utility process with the
// default session, against an HTTP/2 target and an HTTP/1.1-only TLS target, with/without the switch.
'use strict'
const { app, BrowserWindow, utilityProcess, session } = require('electron')
const { monitorEventLoopDelay } = require('perf_hooks')
const path = require('path')
if (process.env.ICL) app.commandLine.appendSwitch('ignore-connections-limit', process.env.ICL)
const stats = async () => JSON.parse(await (await fetch('http://127.0.0.1:18090/stats')).text())
const reset = async () => (await fetch('http://127.0.0.1:18090/reset')).text()
app.whenReady().then(async () => {
  session.defaultSession.setCertificateVerifyProc((_req, cb) => cb(0)) // lab only: trust the self-signed target
  const win = new BrowserWindow({ show: true, webPreferences: { contextIsolation: true, sandbox: true } })
  await win.loadFile(path.join(__dirname, 'page3.html'))
  const child = utilityProcess.fork(path.join(__dirname, 'child3.js'), [], { session: session.defaultSession, stdio: 'ignore' })
  await new Promise(r => child.once('spawn', r)); await new Promise(r => setTimeout(r, 500))
  for (const [tname, base] of [['HTTP/2 target', 'https://127.0.0.1:18453'], ['HTTP/1.1-only TLS target', 'https://127.0.0.1:18454']]) {
    for (const sender of ['page fetch', 'utility net.fetch (session)']) for (const n of [50, 200]) {
      await session.defaultSession.closeAllConnections(); await reset()
      const h = monitorEventLoopDelay({ resolution: 1 }); h.enable()
      const url = `${base}/d?ms=500`
      const r = sender === 'page fetch'
        ? await win.webContents.executeJavaScript(`burst(${JSON.stringify(url)}, ${n}, 'get').then(x=>x, e=>({err:String(e)}))`)
        : await new Promise(ok => { child.once('message', ok); child.postMessage({ url, n, mode: 'net' }) })
      h.disable(); const st = await stats()
      console.log(JSON.stringify({ test: 'chromium-tls', icl: process.env.ICL || '', target: tname, sender, n, wallMs: Math.round(r.wall), err: r.err, serverPeakInflight: st.peak, arrivalSpreadMs: +st.spreadMs.toFixed(1), conns: st.conns, protos: st.protos, mainLoopDelayMaxMs: +(h.max / 1e6).toFixed(1) }))
    }
  }
  child.kill(); app.quit()
})
