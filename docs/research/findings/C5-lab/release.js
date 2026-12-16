// How close together can N requests reach the server? Server-side arrival spread for 4 send styles.
'use strict'
const undici = require('undici'); const net = require('net'); const http = require('http')
const stats = async () => JSON.parse(await (await fetch('http://127.0.0.1:18080/stats')).text())
const reset = () => fetch('http://127.0.0.1:18080/reset').then(r => r.text())
const med = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]
async function undiciCold(n) { const a = new undici.Agent(); await Promise.all(Array.from({ length: n }, (_, i) => undici.request(`http://127.0.0.1:18080/d?ms=50&i=${i}`, { dispatcher: a }).then(r => r.body.dump()))); await a.close() }
async function undiciWarm(n) {
  const a = new undici.Agent()
  await Promise.all(Array.from({ length: n }, (_, i) => undici.request(`http://127.0.0.1:18080/warm?ms=300&i=${i}`, { dispatcher: a }).then(r => r.body.dump())))
  await reset()
  await Promise.all(Array.from({ length: n }, (_, i) => undici.request(`http://127.0.0.1:18080/d?ms=50&i=${i}`, { dispatcher: a }).then(r => r.body.dump()))); await a.close()
}
async function rawSockets(n, lastByte) {
  const socks = await Promise.all(Array.from({ length: n }, () => new Promise(ok => { const s = net.connect(18080, '127.0.0.1', () => ok(s)); s.setNoDelay(true); s.on('data', () => {}) })))
  const reqs = socks.map((_, i) => Buffer.from(`GET /d?ms=50&i=${i} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n`))
  if (lastByte) { socks.forEach((s, i) => s.write(reqs[i].subarray(0, -1))); await new Promise(r => setTimeout(r, 200)); socks.forEach((s, i) => s.write(reqs[i].subarray(-1))) }
  else socks.forEach((s, i) => s.write(reqs[i]))
  await new Promise(r => setTimeout(r, 400)); socks.forEach(s => s.destroy())
}
;(async () => {
  for (const n of [50, 200]) {
    for (const [name, fn] of [['undici, cold (connect + send)', undiciCold], ['undici, connections pre-warmed', undiciWarm], ['raw sockets pre-connected, full write', n => rawSockets(n, false)], ['raw sockets, last-byte sync', n => rawSockets(n, true)]]) {
      const spreads = []
      for (let k = 0; k < 5; k++) { await reset(); await fn(n); spreads.push((await stats()).spreadMs) }
      console.log(JSON.stringify({ n, style: name, arrivalSpreadMsMedianOf5: +med(spreads).toFixed(2), min: +Math.min(...spreads).toFixed(2), max: +Math.max(...spreads).toFixed(2) }))
    }
  }
})()
