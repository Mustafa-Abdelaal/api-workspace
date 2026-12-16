// Pair with a running helper (code from PB_CODE_FILE), send one batch, print the first result and done.
import fs from 'node:fs'; import WebSocket from 'ws'
const [n, conc, url] = [+process.argv[2] || 200, +process.argv[3] || 200, process.argv[4] || 'http://127.0.0.1:18080/?ms=500']
const ws = new WebSocket('ws://127.0.0.1:47219/v0', { origin: 'https://postboy.example.com' })
let first = null
ws.on('open', () => ws.send(JSON.stringify({ type: 'pair', code: fs.readFileSync(process.env.PB_CODE_FILE, 'utf8') })))
ws.on('message', d => { const m = JSON.parse(d)
  if (m.type === 'paired') ws.send(JSON.stringify({ type: 'batch', id: 'x', concurrency: conc, requests: Array.from({ length: n }, (_, i) => ({ rid: i, url })) }))
  else if (m.type === 'result' && !first) { first = m; delete first.body; console.log('first', JSON.stringify(first)) }
  else if (m.type === 'done' || m.type === 'error') { console.log(JSON.stringify(m)); ws.close() } })
