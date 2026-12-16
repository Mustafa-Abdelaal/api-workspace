'use strict'
const { app, BrowserWindow, net, utilityProcess } = require('electron')
const { monitorEventLoopDelay, performance } = require('perf_hooks')
const { Worker } = require('worker_threads')
const path = require('path')
const { undiciBurst, nodeHttpBurst, fetchBurst } = require('./sender')
const BASE = 'http://127.0.0.1:18080'
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1) }
const get = async (p) => (await fetch(BASE + p)).text()
let win, util, worker
function inUtility(url, n, opt) { return new Promise(ok => { util.once('message', ok); util.postMessage({ url, n, opt }) }) }
function inWorker(url, n, opt) { return new Promise(ok => { worker.once('message', ok); worker.postMessage({ url, n, opt }) }) }

const modes = {
  'renderer-fetch (Chromium)': (url, n) => win.webContents.executeJavaScript(`burst(${JSON.stringify(url)},${n})`),
  'electron net.fetch (main)': (url, n) => fetchBurst(net.fetch, url, n),
  'node http Agent (main)': (url, n) => nodeHttpBurst(url, n),
  'node global fetch (main)': (url, n) => fetchBurst(globalThis.fetch, url, n),
  'undici 8 Agent (main)': (url, n) => undiciBurst(url, n),
  'undici 8 in utilityProcess': (url, n) => inUtility(url, n),
  'undici 8 in worker thread': (url, n) => inWorker(url, n),
}

app.whenReady().then(async () => {
  win = new BrowserWindow({ show: true, width: 400, height: 200, webPreferences: { contextIsolation: true, sandbox: true } })
  await win.loadFile(path.join(__dirname, 'page.html'))
  util = utilityProcess.fork(path.join(__dirname, 'child.js'))
  worker = new Worker(path.join(__dirname, 'child.js'))
  await new Promise(r => setTimeout(r, 1000))
  const Ns = (process.env.NS || '50,200,500').split(',').map(Number)
  const ms = +process.env.MS || 500
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null
  const out = []
  for (const [name, fn] of Object.entries(modes)) {
    if (only && !only.test(name)) continue
    for (const n of Ns) {
      if (name.startsWith('renderer') && n > 200) continue
      await get('/reset')
      await win.webContents.executeJavaScript('resetGaps()')
      const h = monitorEventLoopDelay({ resolution: 1 }); h.enable()
      const t0 = performance.now()
      const r = await fn(`${BASE}/d?ms=${ms}&size=${process.env.SIZE || 64}`, n)
      const wall = performance.now() - t0
      h.disable()
      const st = JSON.parse(await get('/stats'))
      const gaps = await win.webContents.executeJavaScript('gapStats()')
      const row = { mode: name, n, wallMs: Math.round(wall), serverPeakInflight: st.peak, arrivalSpreadMs: +st.spreadMs.toFixed(1), mainLoopDelayMaxMs: +(h.max / 1e6).toFixed(1), mainLoopDelayP99Ms: +(h.percentile(99) / 1e6).toFixed(1), rendererFrameGapMaxMs: gaps && gaps.max, framesOver50ms: gaps && gaps.over50 }
      if (r.ttfb) Object.assign(row, { ttfbP50: q(r.ttfb, .5), ttfbMax: q(r.ttfb, 1) })
      out.push(row); console.log(JSON.stringify(row))
    }
  }
  util.kill(); await worker.terminate(); app.quit()
})
