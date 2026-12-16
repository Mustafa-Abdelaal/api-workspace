'use strict'
// Runs a burst in a utilityProcess (process.parentPort) or a worker thread (parentPort).
const { undiciBurst } = require('./sender')
const port = process.parentPort || require('worker_threads').parentPort
port.on('message', async (e) => {
  const msg = e && e.data !== undefined && process.parentPort ? e.data : e
  const r = await undiciBurst(msg.url, msg.n, msg.opt || {})
  port.postMessage(r)
})
