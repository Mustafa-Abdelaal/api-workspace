// Timing accuracy: naive (promise start -> headers) vs undici diagnostics_channel (headers written -> headers received).
'use strict'
const dc = require('diagnostics_channel'); const undici = require('undici'); const { performance } = require('perf_hooks')
const t = new WeakMap()
dc.channel('undici:client:sendHeaders').subscribe(({ request }) => { (t.get(request) || t.set(request, {}).get(request)).sent = performance.now() })
dc.channel('undici:request:headers').subscribe(({ request }) => { const o = t.get(request); if (o) o.hdr = performance.now() })
dc.channel('undici:request:create').subscribe(({ request }) => { t.set(request, { created: performance.now() }) })
let reqs = []
dc.channel('undici:request:create').subscribe(({ request }) => reqs.push(request))
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1) }
async function run(n, ms, size, connections) {
  reqs = []
  const agent = new undici.Agent({ connections })
  const naive = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const s = performance.now(); const r = await undici.request(`http://127.0.0.1:18080/d?ms=${ms}&size=${size}&i=${i}`, { dispatcher: agent }); const h = performance.now() - s; await r.body.arrayBuffer(); return h
  }))
  await agent.close()
  const wait = reqs.map(r => t.get(r)).filter(o => o && o.sent && o.hdr).map(o => o.hdr - o.sent)
  const queued = reqs.map(r => t.get(r)).filter(o => o && o.sent).map(o => o.sent - o.created)
  const sentAt = reqs.map(r => t.get(r).sent).filter(Boolean); const sendSpread = Math.max(...sentAt) - Math.min(...sentAt)
  console.log(JSON.stringify({ n, serverHoldMs: ms, bodyKB: size / 1024, connections: connections ?? 'unlimited', naiveTtfbP50: q(naive, .5), naiveTtfbMax: q(naive, 1), wireWaitP50: q(wait, .5), wireWaitMax: q(wait, 1), queuedBeforeWriteMax: q(queued, 1), headerWriteSpreadMs: +sendSpread.toFixed(1) }))
}
;(async () => {
  for (const n of [50, 200, 500]) await run(n, 500, 64)
  await run(500, 200, 262144)
  await run(50, 500, 64, 6)
})()
