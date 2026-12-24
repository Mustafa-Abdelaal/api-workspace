// Toy race target for the P1 CLI probe. MODE=buggy: check-then-set with an await in between
// (the classic double-redeem bug). MODE=fixed: the check and the set are one step.
import http from 'node:http'
const MODE = process.env.MODE ?? 'buggy'
const PORT = Number(process.env.PORT ?? 8787)
let redeemed = false
let inFlight = 0, peak = 0
const server = http.createServer(async (req, res) => {
  inFlight++; peak = Math.max(peak, inFlight)
  let body = ''
  for await (const chunk of req) body += chunk
  const send = (status, obj) => { inFlight--; res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
  if (req.url === '/reset') { redeemed = false; peak = 0; return send(200, { ok: true }) }
  if (req.url === '/stats') return send(200, { peak })
  if (req.method === 'POST' && req.url === '/login') {
    const { email } = JSON.parse(body || '{}')
    return send(200, { data: { token: 'tok_' + Buffer.from(String(email)).toString('hex'), user: { email } } })
  }
  if (req.method === 'POST' && req.url === '/coupons/WELCOME/redeem') {
    if (!String(req.headers.authorization ?? '').startsWith('Bearer tok_')) return send(401, { message: 'Unauthenticated.' })
    if (MODE === 'fixed') {
      if (redeemed) return send(409, { message: 'Already redeemed' })
      redeemed = true
      await new Promise((r) => setTimeout(r, 150))
      return send(200, { data: { redeemed: true } })
    }
    if (redeemed) return send(409, { message: 'Already redeemed' })
    await new Promise((r) => setTimeout(r, 150)) // the read-then-write gap
    redeemed = true
    return send(200, { data: { redeemed: true } })
  }
  send(404, { message: 'Not found' })
})
server.listen(PORT, '127.0.0.1', () => console.log(`race target ${MODE} on ${PORT}`))
