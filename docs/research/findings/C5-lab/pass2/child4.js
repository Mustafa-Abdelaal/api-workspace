// Utility process for E7: report own fd limit, then open N sockets at once with undici.
'use strict'
const fs = require('fs'); const undici = require('undici')
process.parentPort.on('message', async ({ data }) => {
  const lim = fs.readFileSync('/proc/self/limits', 'utf8').split('\n').find(l => l.startsWith('Max open files')).trim().split(/\s+/)
  const agent = new undici.Agent({ connections: null })
  let ok = 0, err = null
  await Promise.all(Array.from({ length: data.n }, async (_, i) => { try { const r = await undici.request(`${data.url}&i=${i}`, { dispatcher: agent }); await r.body.arrayBuffer(); ok++ } catch (e) { err = err || e.code || String(e) } }))
  await agent.close()
  process.parentPort.postMessage({ soft: lim[3], hard: lim[4], ok, err })
})
