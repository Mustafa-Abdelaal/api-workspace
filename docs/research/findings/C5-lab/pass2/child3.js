// Utility-process sender for E5: Electron net.fetch (Chromium stack) or undici, on request.
'use strict'
const { net } = require('electron')
const { performance } = require('perf_hooks')
let undici; try { undici = require('undici') } catch {}
process.parentPort.on('message', async ({ data }) => {
  const { url, n, mode } = data
  const agent = mode === 'undici' ? new undici.Agent({ connections: null }) : null
  const t0 = performance.now(); let peakRss = process.memoryUsage().rss
  const one = async (i) => {
    const s = performance.now()
    if (mode === 'undici') { const r = await undici.request(url + '&i=' + i, { dispatcher: agent }); const t = performance.now() - s; await r.body.arrayBuffer(); return t }
    const r = await net.fetch(url + '&i=' + i); const t = performance.now() - s; await r.arrayBuffer(); return t
  }
  const iv = setInterval(() => { peakRss = Math.max(peakRss, process.memoryUsage().rss) }, 20)
  let ttfb, err
  try { ttfb = await Promise.all(Array.from({ length: n }, (_, i) => one(i))) } catch (e) { err = String(e) }
  clearInterval(iv)
  if (agent) await agent.close()
  process.parentPort.postMessage({ wall: performance.now() - t0, ttfbMax: ttfb && Math.max(...ttfb), err, peakRssMB: Math.round(peakRss / 1048576), idleRssMB: null })
})
