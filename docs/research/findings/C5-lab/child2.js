// utilityProcess: receives a MessagePort to the renderer, sends bodies straight to it.
const { performance } = require('perf_hooks')
let rport
process.parentPort.on('message', (e) => {
  if (e.ports && e.ports.length) { rport = e.ports[0]; rport.start(); return }
  const { bytes } = e.data
  const buf = new Uint8Array(bytes).fill(97)
  const t0 = performance.now()
  rport.once('message', () => process.parentPort.postMessage({ ms: performance.now() - t0 }))
  rport.postMessage(buf)
})
