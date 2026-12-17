// E8: Go sidecar sender spawned by Electron main (child_process, JSON lines over stdio) vs undici in a utility process.
'use strict'
const { app } = require('electron'); const { spawn } = require('child_process'); const { monitorEventLoopDelay } = require('perf_hooks'); const fs = require('fs'); const path = require('path')
const BASE = 'http://127.0.0.1:18090'
const get = async (p) => (await fetch(BASE + p)).text()
const rss = (pid) => Math.round(+fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmHWM:\s+(\d+)/)[1] / 1024)
app.whenReady().then(async () => {
  const t = performance.now()
  const go = spawn(path.join(__dirname, 'gosender/gosender'), [], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = []; let buf = ''
  go.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1) } })
  const next = () => new Promise(ok => { const iv = setInterval(() => { if (lines.length) { clearInterval(iv); ok(lines.shift()) } }, 1) })
  for (const n of [50, 200, 500]) {
    await get('/reset')
    const h = monitorEventLoopDelay({ resolution: 1 }); h.enable()
    go.stdin.write(JSON.stringify({ url: `${BASE}/d?ms=500&size=${process.env.SIZE || 64}`, n }) + '\n')
    const r = await next(); h.disable()
    const st = JSON.parse(await get('/stats'))
    console.log(JSON.stringify({ test: 'go-sidecar', n, size: +(process.env.SIZE || 64), wallMs: r.wallMs, serverPeakInflight: st.peak, arrivalSpreadMs: +st.spreadMs.toFixed(1), wireWaitP50Ms: +r.waitP50.toFixed(1), wireWaitMaxMs: +r.waitMax.toFixed(1), sidecarPeakRssMB: rss(go.pid), mainLoopDelayMaxMs: +(h.max / 1e6).toFixed(1) }))
  }
  go.kill(); app.quit()
})
