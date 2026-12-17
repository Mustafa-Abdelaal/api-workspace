// U4 lab server. One process, three listeners, no packages (Node 22+):
//   http://127.0.0.1:8080   HTTP/1.1, serves page.html and /work  (same-origin, like the relay call in the web build)
//   https://localhost:8443  HTTP/2 (TLS, self-signed), serves page.html and /work
//   http://127.0.0.2:9080   HTTP/1.1 cross-origin target with CORS; sends Timing-Allow-Origin only when ?tao=1
// /work?run=ID&hold=MS records when the handler started (the "arrival", server clock), how many
// requests were inside the handler at once, holds MS, then answers. /stats?run=ID returns the log.
import http from 'node:http'
import http2 from 'node:http2'
import fs from 'node:fs'
import { performance } from 'node:perf_hooks'

const dir = new URL('.', import.meta.url).pathname
const page = () => fs.readFileSync(dir + 'page.html')
const runs = new Map() // run -> { arrivals: [{ms, thread}], active, peak }
const nowEpochMs = () => performance.timeOrigin + performance.now()

function cors(req, headers) {
  const origin = req.headers.origin
  if (origin) {
    headers['access-control-allow-origin'] = origin
    headers['access-control-allow-headers'] = 'x-thread, authorization'
    headers['access-control-expose-headers'] = 'server-timing'
  }
}

function handle(req, res) {
  const url = new URL(req.url, 'http://x')
  const headers = {}
  cors(req, headers)
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end() }
  if (url.pathname === '/page.html' || url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page())
  }
  if (url.pathname === '/stats') {
    const r = runs.get(url.searchParams.get('run')) || { arrivals: [], peak: 0 }
    res.writeHead(200, { ...headers, 'content-type': 'application/json' })
    return res.end(JSON.stringify({ arrivals: r.arrivals, peak: r.peak }))
  }
  if (url.pathname === '/work') {
    const id = url.searchParams.get('run')
    const hold = +(url.searchParams.get('hold') || 100)
    if (!runs.has(id)) runs.set(id, { arrivals: [], active: 0, peak: 0, winner: null })
    const r = runs.get(id)
    const arrivedAt = nowEpochMs()
    const thread = req.headers['x-thread'] ?? null
    r.arrivals.push({ ms: arrivedAt, thread })
    r.active++; r.peak = Math.max(r.peak, r.active)
    // A check-then-act "coupon": whoever is first to look while nobody has claimed it wins,
    // but the claim is only written after `hold` ms, so overlapping requests all win.
    const sawFree = r.winner === null
    setTimeout(() => {
      if (sawFree && r.winner === null) r.winner = thread
      r.active--
      if (url.searchParams.get('tao') === '1') headers['timing-allow-origin'] = '*'
      if (url.searchParams.get('cc') === '1') headers['cache-control'] = 'no-cache, private'
      headers['server-timing'] = `arrive;desc="${arrivedAt.toFixed(3)}"`
      const won = sawFree
      res.writeHead(won ? 201 : 409, { ...headers, 'content-type': 'application/json' })
      res.end(JSON.stringify({ won, arrivedAt, serverMs: nowEpochMs() - arrivedAt }))
    }, hold)
    return
  }
  res.writeHead(404, headers); res.end()
}

http.createServer({ keepAlive: true }, handle).listen(8080, '127.0.0.1')
http.createServer({ keepAlive: true }, handle).listen(9080, '127.0.0.2')
http2.createSecureServer({
  key: fs.readFileSync(dir + 'key.pem'), cert: fs.readFileSync(dir + 'cert.pem'), allowHTTP1: true,
  settings: { maxConcurrentStreams: 256 },
}, handle).listen(8443, 'localhost')
console.log('u4 lab server up: 8080 h1, 8443 h2, 127.0.0.2:9080 cross-origin h1')
