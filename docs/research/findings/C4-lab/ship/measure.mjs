// Start-up (spawn -> first stdout line), idle RSS, and a 200 x 500 ms batch through each helper. Lab only.
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import WebSocket from 'ws'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const [name, bin, kind, port] = process.argv.slice(2)
const env = { ...process.env, PB_STORE: '/tmp/m-store.json', PB_CODE_FILE: '/tmp/m-code', PB_ORIGINS: 'https://postboy.example.com' }
async function startOnce() {
  fs.rmSync('/tmp/m-store.json', { force: true }); fs.rmSync('/tmp/m-code', { force: true })
  const t0 = process.hrtime.bigint(); const p = spawn(bin, bin.endsWith('.mjs') ? [] : [], { env })
  await new Promise(r => p.stdout.once('data', r)); const ms = Number(process.hrtime.bigint() - t0) / 1e6
  return { p, ms }
}
const times = []
for (let i = 0; i < 10; i++) { const { p, ms } = await startOnce(); times.push(ms); p.kill(); await sleep(150) }
times.sort((a, b) => a - b)
const { p } = await startOnce(); await sleep(1000)
const rss = +fs.readFileSync(`/proc/${p.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1] / 1024
await fetch('http://127.0.0.1:18080/reset')
const url = 'http://127.0.0.1:18080/?ms=500'
const done = await new Promise(res => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/v0`, { origin: 'https://postboy.example.com' })
  ws.on('error', e => res({ err: e.message }))
  ws.on('open', () => kind === 'ref' ? ws.send(JSON.stringify({ type: 'pair', code: fs.readFileSync('/tmp/m-code', 'utf8') }))
                                     : ws.send(JSON.stringify({ n: 200, url, concurrency: 200 })))
  ws.on('message', d => { const m = JSON.parse(d)
    if (m.type === 'paired') ws.send(JSON.stringify({ type: 'batch', id: 'm', concurrency: 200, requests: Array.from({ length: 200 }, (_, i) => ({ rid: i, url })) }))
    else if (kind !== 'ref' || m.type === 'done') { res(m); ws.close() } })
  setTimeout(() => res({ err: 'timeout' }), 15000)
})
await sleep(300)
const stats = await (await fetch('http://127.0.0.1:18080/stats')).json()
const rssAfter = fs.existsSync(`/proc/${p.pid}/status`) ? +fs.readFileSync(`/proc/${p.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)[1] / 1024 : null
p.kill()
const size = fs.statSync(bin).size
console.log(JSON.stringify({ name, sizeMB: +(size / 1e6).toFixed(1), startupMsMedian: +times[5].toFixed(1), startupMsMin: +times[0].toFixed(1), startupMsMax: +times[9].toFixed(1),
  idleRssMB: +rss.toFixed(1), rssAfterBatchMB: rssAfter && +rssAfter.toFixed(1), batch: { ok: done.ok, wallMs: done.wallMs, err: done.err }, serverPeak: stats.peak, arrivalSpreadMs: +stats.spreadMs.toFixed(1) }))
