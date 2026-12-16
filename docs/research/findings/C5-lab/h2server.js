'use strict'
const http2 = require('http2'), fs = require('fs')
let inflight = 0, peak = 0, arrivals = [], sessions = 0
const s = http2.createSecureServer({ key: fs.readFileSync(__dirname + '/key.pem'), cert: fs.readFileSync(__dirname + '/cert.pem'), allowHTTP1: true, settings: { maxConcurrentStreams: 1000 } })
s.on('session', () => sessions++)
s.on('request', (req, res) => {
  const u = new URL(req.url, 'https://x')
  if (u.pathname === '/stats') { const a = arrivals.slice().sort((x,y)=>x<y?-1:1); res.end(JSON.stringify({ count: a.length, peak, sessions, spreadMs: a.length ? Number(a[a.length-1]-a[0])/1e6 : 0, httpVersion: req.httpVersion })); return }
  if (u.pathname === '/reset') { inflight = 0; peak = 0; arrivals = []; sessions = 0; res.end('ok'); return }
  arrivals.push(process.hrtime.bigint()); inflight++; if (inflight > peak) peak = inflight
  const ms = +u.searchParams.get('ms') || 0
  req.resume(); req.on('end', () => setTimeout(() => { inflight--; res.end('v=' + req.httpVersion) }, ms))
})
s.listen(+process.argv[2] || 18443, '127.0.0.1', () => console.log('h2 listening'))
