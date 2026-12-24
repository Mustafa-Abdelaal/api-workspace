'use strict'
// Shared burst senders. Each returns {wall, ttfb:[], total:[]} in ms.
const { performance } = require('perf_hooks')
const http = require('http')
let undici; try { undici = require('undici') } catch { }

async function undiciBurst(url, n, opt = {}) {
  const agent = opt.agent || new undici.Agent({ connections: opt.connections ?? null, pipelining: opt.pipelining ?? 1, allowH2: !!opt.h2, connect: opt.connect })
  const t0 = performance.now()
  const res = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const s = performance.now()
    const r = await undici.request(url + '&i=' + i, { dispatcher: agent })
    const ttfb = performance.now() - s
    await r.body.arrayBuffer()
    return { ttfb, total: performance.now() - s, status: r.statusCode }
  }))
  const wall = performance.now() - t0
  if (!opt.agent) await agent.close()
  return { wall, ttfb: res.map(r => r.ttfb), total: res.map(r => r.total), statuses: [...new Set(res.map(r => r.status))] }
}

async function nodeHttpBurst(url, n, opt = {}) {
  const agent = opt.agent || new http.Agent({ keepAlive: true, maxSockets: opt.maxSockets ?? Infinity })
  const t0 = performance.now()
  const res = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, bad) => {
    const s = performance.now()
    const req = http.get(url + '&i=' + i, { agent }, r => { const ttfb = performance.now() - s; r.resume(); r.on('end', () => ok({ ttfb, total: performance.now() - s })) })
    req.on('error', bad)
  })))
  const wall = performance.now() - t0
  if (!opt.agent) agent.destroy()
  return { wall, ttfb: res.map(r => r.ttfb), total: res.map(r => r.total) }
}

async function fetchBurst(fetchFn, url, n) {
  const t0 = performance.now()
  const res = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const s = performance.now(); const r = await fetchFn(url + '&i=' + i); const ttfb = performance.now() - s
    await r.arrayBuffer(); return { ttfb, total: performance.now() - s }
  }))
  return { wall: performance.now() - t0, ttfb: res.map(r => r.ttfb), total: res.map(r => r.total) }
}
module.exports = { undiciBurst, nodeHttpBurst, fetchBurst }
