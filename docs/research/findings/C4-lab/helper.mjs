// Postboy helper, reference sketch for research C4 (not production code).
// One WebSocket on 127.0.0.1, protocol "postboy-helper/0": pair, batch in, results streamed out.
// Deps: ws, undici. Node 22+.
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { WebSocketServer } from 'ws'
import { Agent, request } from 'undici'

const PORT = +(process.env.PB_PORT || 47219)
const ORIGINS = (process.env.PB_ORIGINS || 'https://postboy.example.com').split(',')
const STORE = process.env.PB_STORE || path.join(os.homedir(), '.postboy-helper.json')
const LIMITS = { maxBatch: 1000, maxConcurrency: 500, maxReqBody: 10 << 20, maxResBody: 5 << 20, maxMsg: 64 << 20 }
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`])
const log = (...a) => process.env.PB_QUIET || console.log(new Date().toISOString(), ...a)

// ---- pairing state: one short code, shown only here, 120 s, 5 tries in total ----
let tokens = new Set(fs.existsSync(STORE) ? JSON.parse(fs.readFileSync(STORE, 'utf8')).tokens : [])
const save = () => fs.writeFileSync(STORE, JSON.stringify({ tokens: [...tokens] }), { mode: 0o600 })
let code = null
function newCode() {
  code = { value: String(crypto.randomInt(0, 1e6)).padStart(6, '0'), until: Date.now() + 120_000, tries: 0 }
  log(`Pairing code: ${code.value} (valid 2 minutes; type it into Postboy)`)
  if (process.env.PB_CODE_FILE) fs.writeFileSync(process.env.PB_CODE_FILE, code.value) // test hook only
}
const eq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
const hashT = t => crypto.createHash('sha256').update(t).digest('hex')

// ---- HTTP: everything except the WebSocket upgrade is refused; no CORS headers at all ----
// Optional popup bridge (PB_BRIDGE=1): a top-level page on the helper's own origin that relays
// between Postboy's window (postMessage, origin-checked) and the helper's WebSocket. For Safari.
const BRIDGE = process.env.PB_BRIDGE === '1'
const SELF_ORIGINS = [`http://127.0.0.1:${PORT}`]
const bridgeHtml = () => `<!doctype html><meta charset=utf-8><title>Postboy helper</title><p>Postboy helper bridge. Keep this tab open.</p><script>
const APP=${JSON.stringify(ORIGINS)}; let ws, q=[];
function up(){ ws=new WebSocket('ws://127.0.0.1:${PORT}/v0'); ws.onopen=()=>{ q.forEach(m=>ws.send(m)); q=[] }; ws.onmessage=e=>APP.forEach(o=>opener&&opener.postMessage(JSON.parse(e.data),o)); ws.onclose=e=>APP.forEach(o=>opener&&opener.postMessage({type:'bridge_closed',code:e.code},o)) }
addEventListener('message',e=>{ if(!APP.includes(e.origin)||e.source!==opener) return; const m=JSON.stringify(e.data); ws.readyState===1?ws.send(m):q.push(m) });
up(); APP.forEach(o=>opener&&opener.postMessage({type:'bridge_ready'},o));
</script>`
const server = http.createServer((req, res) => {
  if (BRIDGE && req.url === '/bridge' && req.method === 'GET' && ALLOWED_HOSTS.has(req.headers.host || '')) {
    return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store', 'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; connect-src ws://127.0.0.1:" + PORT }).end(bridgeHtml())
  }
  res.writeHead(404).end()
})
const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.maxMsg })
server.on('upgrade', (req, socket, head) => {
  const deny = (code, why) => { log('refused upgrade:', why); socket.end(`HTTP/1.1 ${code} No\r\nConnection: close\r\n\r\n`) }
  if (!ALLOWED_HOSTS.has(req.headers.host || '')) return deny(421, 'host ' + req.headers.host)        // DNS rebinding
  if (!ORIGINS.includes(req.headers.origin || '') && !(BRIDGE && SELF_ORIGINS.includes(req.headers.origin))) return deny(403, 'origin ' + req.headers.origin)   // CSWSH, other sites, curl
  if (req.url !== '/v0') return deny(404, 'path')                                                     // no query-string tokens
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return deny(403, 'peer')
  wss.handleUpgrade(req, socket, head, ws => session(ws, req.headers.origin))
})

let failedAuth = 0
function session(ws, origin) {
  let authed = false
  const runs = new Map()
  const send = o => ws.readyState === 1 && ws.send(JSON.stringify(o))
  const timer = setTimeout(() => !authed && ws.close(4401, 'auth timeout'), 10_000)
  ws.on('message', async (data, isBinary) => {
    if (isBinary) return ws.close(4400, 'unexpected binary')
    let m; try { m = JSON.parse(data) } catch { return ws.close(4400, 'bad json') }
    if (!authed) {
      if (failedAuth >= 20) return ws.close(4429, 'locked; restart helper')
      if (m.type === 'hello' && typeof m.token === 'string' && [...tokens].some(t => eq(t, hashT(m.token)))) {
        authed = true; clearTimeout(timer)
        return send({ type: 'welcome', v: 0, helper: '0.0-research', limits: LIMITS })
      }
      if (m.type === 'pair' && typeof m.code === 'string') {
        if (!code || Date.now() > code.until || code.tries >= 5) { code = null; return send({ type: 'error', code: 'no_code', msg: 'Ask the helper for a new code' }) }
        code.tries++
        if (!eq(m.code, code.value)) { failedAuth++; return send({ type: 'error', code: 'bad_code' }) }
        code = null
        const t = crypto.randomBytes(32).toString('base64url'); tokens.add(hashT(t)); save()
        authed = true; clearTimeout(timer)
        log('paired with', origin)
        return send({ type: 'paired', token: t, v: 0, helper: '0.0-research', limits: LIMITS })
      }
      failedAuth++
      return ws.close(4401, 'not paired')
    }
    if (m.type === 'batch') return runBatch(m, send, runs)
    if (m.type === 'abort') { runs.get(m.id)?.abort(); return }
    if (m.type === 'unpair') { tokens.clear(); save(); return ws.close(4401, 'unpaired') }
    send({ type: 'error', code: 'unknown_type' })
  })
  ws.on('close', () => { for (const c of runs.values()) c.abort() })
}

// ---- target rules: http(s) only, never the helper itself; everything else allowed (reaching localhost/VPN is the point) ----
function checkUrl(u) {
  let url; try { url = new URL(u) } catch { return 'bad url' }
  if (!['http:', 'https:'].includes(url.protocol)) return 'scheme'
  const h = url.hostname.replace(/^\[|\]$/g, '')
  const self = ['127.0.0.1', 'localhost', '::1', '0.0.0.0', '::'].includes(h) || h.endsWith('.localhost') || /^127\./.test(h)
  if (self && +(url.port || (url.protocol === 'https:' ? 443 : 80)) === PORT) return 'helper itself'
  return null
}


async function runBatch(m, send, runs) {
  const reqs = Array.isArray(m.requests) ? m.requests : []
  const conc = Math.min(+m.concurrency || 6, LIMITS.maxConcurrency)
  if (!m.id || reqs.length === 0 || reqs.length > LIMITS.maxBatch) return send({ type: 'error', id: m.id, code: 'batch_size' })
  for (const r of reqs) {
    const why = checkUrl(r.url)
    if (why) return send({ type: 'error', id: m.id, code: 'refused_target', rid: r.rid, msg: why })
    if ((r.body?.length || 0) > LIMITS.maxReqBody) return send({ type: 'error', id: m.id, code: 'body_too_big', rid: r.rid })
  }
  const ctl = new AbortController(); runs.set(m.id, ctl)
  const agent = new Agent({ connections: conc, pipelining: 1, connect: { rejectUnauthorized: !m.insecureTls } })
  const t0 = performance.now()
  send({ type: 'accepted', id: m.id, n: reqs.length, concurrency: conc, t0: performance.timeOrigin + t0 })
  let next = 0, ok = 0, failed = 0
  async function one(r) {
    const q = performance.now() - t0, rec = { type: 'result', id: m.id, rid: r.rid, queuedMs: +q.toFixed(3) }
    try {
      const res = await request(r.url, { method: r.method || 'GET', headers: r.headers || {}, body: r.body ?? undefined,
        dispatcher: agent, signal: ctl.signal, headersTimeout: r.timeoutMs || 120_000, bodyTimeout: r.timeoutMs || 120_000 })
      const chunks = []; let size = 0, truncated = false
      for await (const c of res.body) { size += c.length; if (size <= LIMITS.maxResBody) chunks.push(c); else truncated = true }
      Object.assign(rec, { status: res.statusCode, headers: res.headers, size, truncated,
        totalMs: +(performance.now() - t0 - q).toFixed(3), body: Buffer.concat(chunks).toString('base64') })
      ok++
    } catch (e) { Object.assign(rec, { error: e.code || e.name, msg: String(e.message).slice(0, 200) }); failed++ }
    send(rec)
  }
  await Promise.all(Array.from({ length: Math.min(conc, reqs.length) }, async () => { while (next < reqs.length) await one(reqs[next++]) }))
  runs.delete(m.id); agent.close()
  send({ type: 'done', id: m.id, ok, failed, wallMs: +(performance.now() - t0).toFixed(1), aborted: ctl.signal.aborted })
}

server.listen(PORT, '127.0.0.1', () => { log(`helper on ws://127.0.0.1:${PORT}/v0 for ${ORIGINS.join(', ')}`); if (!tokens.size || process.env.PB_CODE_FILE) newCode() })
process.stdin.on?.('data', () => newCode()) // press Enter for a new code
