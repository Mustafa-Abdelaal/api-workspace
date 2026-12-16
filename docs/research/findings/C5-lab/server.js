// Test target: HTTP/1.1 server that holds each request for ?ms= and records arrivals.
'use strict'
const http = require('http')
const port = +process.argv[2] || 18080
let inflight = 0, peak = 0, arrivals = [], firstByteArrivals = []
const srv = http.createServer((req, res) => {
  res.setHeader('access-control-allow-origin','*'); res.setHeader('access-control-expose-headers','*'); res.setHeader('timing-allow-origin','*')
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/stats') {
    const a = arrivals.slice().sort((x, y) => (x < y ? -1 : 1))
    const spreadMs = a.length ? Number(a[a.length - 1] - a[0]) / 1e6 : 0
    const body = JSON.stringify({ count: a.length, peak, spreadMs, arrivalsNs: a.map(String) })
    res.end(body); return
  }
  if (u.pathname === '/reset') { inflight = 0; peak = 0; arrivals = []; res.end('ok'); return }
  const t = process.hrtime.bigint()
  arrivals.push(t)
  inflight++; if (inflight > peak) peak = inflight
  const ms = +u.searchParams.get('ms') || 0
  const size = +u.searchParams.get('size') || 64
  let body = []
  req.on('data', c => body.push(c))
  req.on('end', () => {
    setTimeout(() => {
      inflight--
      res.setHeader('x-arrive-ns', String(t))
      res.setHeader('content-type', 'application/octet-stream')
      res.end(Buffer.alloc(size, 97))
    }, ms)
  })
})
srv.keepAliveTimeout = 60000
srv.headersTimeout = 61000
srv.maxRequestsPerSocket = 0
srv.listen(port, '127.0.0.1', 2048, () => console.log('listening', port))
