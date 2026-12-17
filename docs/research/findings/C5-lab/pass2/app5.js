// E5: Electron net.fetch inside a utilityProcess, with no session / defaultSession / a partition,
// with and without --ignore-connections-limit; undici in the same kind of process for comparison.
'use strict'
const { app, utilityProcess, session } = require('electron')
const { monitorEventLoopDelay } = require('perf_hooks')
const path = require('path')
if (process.env.FEAT) app.commandLine.appendSwitch('enable-features', process.env.FEAT)
if (process.env.ICL) app.commandLine.appendSwitch('ignore-connections-limit', process.env.ICL)
const BASE = 'http://127.0.0.1:18090'
const get = async (p) => (await fetch(BASE + p)).text()
app.whenReady().then(async () => {
  const kinds = { 'net, no session': {}, 'net, defaultSession': { session: session.defaultSession }, 'net, partition run1': { partition: 'run1' }, 'undici': {} }
  for (const [name, opts] of Object.entries(kinds)) {
    const child = utilityProcess.fork(path.join(__dirname, 'child3.js'), [], { ...opts, stdio: 'ignore' })
    await new Promise(r => child.once('spawn', r)); await new Promise(r => setTimeout(r, 300))
    for (const n of (process.env.NS || '50,200,500').split(',').map(Number)) {
      await get('/reset')
      const h = monitorEventLoopDelay({ resolution: 1 }); h.enable()
      const r = await new Promise(ok => { child.once('message', ok); child.postMessage({ url: `${BASE}/d?ms=500&size=${process.env.SIZE || 64}`, n, mode: name === 'undici' ? 'undici' : 'net' }) })
      h.disable()
      const st = JSON.parse(await get('/stats'))
      console.log(JSON.stringify({ test: 'utility-sender', features: process.env.FEAT || '', icl: process.env.ICL || '', sender: name, n, size: +(process.env.SIZE || 64), wallMs: Math.round(r.wall), serverPeakInflight: st.peak, arrivalSpreadMs: +st.spreadMs.toFixed(1), conns: st.conns, mainLoopDelayMaxMs: +(h.max / 1e6).toFixed(1), utilityPeakRssMB: r.peakRssMB, err: r.err }))
    }
    child.kill()
  }
  app.quit()
})
