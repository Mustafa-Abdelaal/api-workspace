// Tiny target: /orders/1 returns a response that drifts from openapi.yaml in three ways
// (total is a string, currency is missing, an extra field appears); /orders/2 matches it
// except for one extra field; /slow/:n takes 300 ms and
// logs when each request arrived, so a runner's sequential vs parallel sending shows.
import http from 'node:http'
import fs from 'node:fs'
const log = process.argv[2] || 'arrivals.log'
http.createServer((req, res) => {
  const t = performance.now()
  if (req.url === '/orders/1') {
    res.setHeader('content-type', 'application/json')
    return res.end(JSON.stringify({ id: 1, total: '200', status: 'paid', extra_internal_flag: true }))
  }
  if (req.url === '/orders/2') {
    res.setHeader('content-type', 'application/json')
    return res.end(JSON.stringify({ id: 2, total: 200, currency: 'EGP', status: 'paid', extra_internal_flag: true }))
  }
  const m = req.url.match(/^\/slow\/(\d+)/)
  if (m) { fs.appendFileSync(log, `${m[1]} ${t.toFixed(1)}\n`); return setTimeout(() => res.end('{"ok":true}'), 300) }
  res.statusCode = 404; res.end()
}).listen(18080, '127.0.0.1')
