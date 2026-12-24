// E4: undici over TLS against the Go target: HTTP/2 stream limits and fresh-TLS bursts.
// Run: ELECTRON_RUN_AS_NODE=1 electron e4.js  (Go target started with -streams N)
'use strict'
const undici = require('undici'); const fs = require('fs'); const { performance } = require('perf_hooks')
const ca = fs.readFileSync(__dirname + '/cert.pem')
const H = 'https://127.0.0.1:18453'
const stats = async () => JSON.parse(await (await undici.request(H + '/stats', { dispatcher: new undici.Agent({ connect: { ca } }) })).body.text())
const reset = async () => (await undici.request(H + '/reset', { dispatcher: new undici.Agent({ connect: { ca } }) })).body.text()
async function run(label, agentOpts, n, ms = 500) {
  await reset()
  const agent = new undici.Agent({ connect: { ca }, ...agentOpts })
  const cpu0 = process.cpuUsage(); const t0 = performance.now()
  await Promise.all(Array.from({ length: n }, async (_, i) => { const r = await undici.request(`${H}/d?ms=${ms}&i=${i}`, { dispatcher: agent }); await r.body.arrayBuffer() }))
  const wall = performance.now() - t0; const cpu = process.cpuUsage(cpu0)
  await agent.close()
  const st = await stats()
  console.log(JSON.stringify({ test: 'tls', label, streamsLimit: +process.env.STREAMS, n, wallMs: Math.round(wall), clientCpuMs: Math.round((cpu.user + cpu.system) / 1000), serverPeakInflight: st.peak, arrivalSpreadMs: +st.spreadMs.toFixed(1), conns: st.conns, protos: st.protos }))
}
;(async () => {
  for (const n of [50, 200, 500]) {
    await run('undici default (allowH2 on, http/1.1 offered first)', {}, n)
    await run('undici preferH2', { connect: { ca, preferH2: true } }, n)
    await run('undici allowH2:false (HTTP/1.1 only)', { allowH2: false }, n)
  }
})()
