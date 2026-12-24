// E3: per-request phases from undici: DNS, connect, TLS (wrapped connector + socket events), then
// queued / sent / wait (TTFB) / download (diagnostics_channel). Validated through delayproxy.js.
// Run: ELECTRON_RUN_AS_NODE=1 electron phases.js   env: PORT (proxy port), N, H2=1, DNS_DELAY
'use strict'
const undici = require('undici'); const dc = require('diagnostics_channel'); const dns = require('dns'); const fs = require('fs')
const { performance } = require('perf_hooks')
const ca = fs.readFileSync(__dirname + '/cert.pem')
const DNS_DELAY = +(process.env.DNS_DELAY || 15)
const sock = new WeakMap() // socket -> {start, dnsDone, connected, secured}
// A resolver stand-in that takes DNS_DELAY ms, so the DNS phase is visible on loopback.
const lookup = (host, opts, cb) => setTimeout(() => dns.lookup('127.0.0.1', opts, cb), DNS_DELAY)
const base = undici.buildConnector({ ca, lookup, servername: 'localhost', allowH2: process.env.H2 === '1' })
function connector(opts, cb) {
  const t = { start: performance.now() }
  const s = base(opts, cb)
  sock.set(s, t)
  s.once('lookup', () => { t.dnsDone = performance.now() })
  s.once('connect', () => { t.connected = performance.now() })
  s.once('secureConnect', () => { t.secured = performance.now() })
  return s
}
const reqs = new Map() // path -> timings
dc.subscribe('undici:request:create', ({ request }) => reqs.set(request.path, { created: performance.now() }))
dc.subscribe('undici:client:sendHeaders', ({ request, socket }) => { const r = reqs.get(request.path); r.sent = performance.now(); r.sock = sock.get(socket) })
dc.subscribe('undici:request:headers', ({ request }) => { reqs.get(request.path).headers = performance.now() })
dc.subscribe('undici:request:trailers', ({ request }) => { reqs.get(request.path).done = performance.now() })
const f = (x) => x == null ? null : +x.toFixed(1)
;(async () => {
  const agent = new undici.Agent({ connect: connector })
  for (const round of ['cold', 'warm']) {
    reqs.clear()
    const N = +(process.env.N || 4)
    await Promise.all(Array.from({ length: N }, async (_, i) => { const r = await undici.request(`https://lab.test:${process.env.PORT}/d?ms=200&size=200000&r=${round}&i=${i}`, { dispatcher: agent }); await r.body.arrayBuffer() }))
    for (const [p, r] of reqs) {
      const s = r.sock || {}
      const fresh = s.start >= r.created - 1
      console.log(JSON.stringify({ test: 'undici-phases', round, h2: process.env.H2 === '1', rttMs: 2 * +process.env.DELAY, dnsDelayMs: DNS_DELAY, freshSocket: fresh,
        dns: fresh ? f(s.dnsDone - s.start) : 0, connect: fresh ? f(s.connected - s.dnsDone) : 0, tls: fresh ? f(s.secured - s.connected) : 0,
        sentAfterCall: f(r.sent - r.created), wait: f(r.headers - r.sent), download: f(r.done - r.headers), total: f(r.done - r.created) }))
    }
  }
  await agent.close()
})()
