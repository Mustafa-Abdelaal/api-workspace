// Security cases for the loopback helper (research C4). Run: node --test security.test.mjs
// Each test simulates what a hostile page, a rebinding page or a local non-browser client can send.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import WebSocket from 'ws'

const PORT = 47219, APP = 'https://postboy.example.com', URL0 = `ws://127.0.0.1:${PORT}/v0`
const dir = fs.mkdtempSync(os.tmpdir() + '/pbh-'), codeFile = dir + '/code'
let helper, target
const sleep = ms => new Promise(r => setTimeout(r, ms))
const open = (opts = {}, url = URL0) => new Promise(res => {
  const ws = new WebSocket(url, { origin: APP, ...opts })
  const out = { ws, msgs: [], status: null, closeCode: null }
  ws.on('message', d => out.msgs.push(JSON.parse(d)))
  ws.on('unexpected-response', (_, r) => { out.status = r.statusCode; res(out) })
  ws.on('error', e => { out.err = e.code || e.message; res(out) })
  ws.on('open', () => res(out))
  ws.on('close', c => { out.closeCode = c })
})
const next = (o, n = 1) => new Promise(async r => { for (let i = 0; i < 200 && o.msgs.length < n; i++) await sleep(10); r(o.msgs[n - 1]) })
const waitClose = async o => { for (let i = 0; i < 200 && o.closeCode === null; i++) await sleep(10); return o.closeCode }
async function pair() {
  const o = await open(); o.ws.send(JSON.stringify({ type: 'pair', code: fs.readFileSync(codeFile, 'utf8') }))
  const m = await next(o); return { o, token: m.token, m }
}
async function restartWithCode() {
  helper?.kill(); await sleep(150); fs.rmSync(codeFile, { force: true })
  helper = spawn(process.env.HELPER_BIN || process.execPath, process.env.HELPER_BIN ? [] : ['helper.mjs'], { env: { ...process.env, PB_STORE: dir + '/store.json', PB_CODE_FILE: codeFile, PB_QUIET: '1', PB_ORIGINS: APP } })
  for (let i = 0; i < 100 && !fs.existsSync(codeFile); i++) await sleep(20)
  await sleep(200)
}

test.before(async () => {
  target = spawn(process.execPath, [new URL('../C5-lab/server.js', import.meta.url).pathname, '18080']); await sleep(300)
  await restartWithCode()
})
test.after(() => { helper.kill(); target.kill() })

test('T1 listens on loopback only (not on the LAN address)', async () => {
  const lan = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)
  if (!lan) return
  const r = await new Promise(res => { const s = net.connect(PORT, lan.address); s.on('connect', () => { s.destroy(); res('open') }); s.on('error', e => res(e.code)) })
  assert.equal(r, 'ECONNREFUSED')
})
test('T2 DNS rebinding: Host other than 127.0.0.1/localhost/[::1] gets 421', async () => {
  const o = await open({ headers: { Host: `evil.example:${PORT}` } }); assert.equal(o.status, 421)
})
test('T3 Host on the right name but wrong port gets 421', async () => {
  const o = await open({ headers: { Host: 'localhost:80' } }); assert.equal(o.status, 421)
})
test('T4 cross-site WebSocket hijacking: foreign Origin gets 403', async () => {
  for (const origin of ['https://evil.example', 'https://postboy.example.com.evil.example', 'http://postboy.example.com', 'null', 'http://127.0.0.1:' + PORT]) {
    const o = await open({ origin }); assert.equal(o.status, 403, origin)
  }
})
test('T5 missing Origin (curl, scripts) gets 403', async () => {
  const ws = await new Promise(res => { const w = new WebSocket(URL0); w.on('unexpected-response', (_, r) => res(r.statusCode)); w.on('open', () => res('open')) })
  assert.equal(ws, 403)
})
test('T6 plain HTTP (simple-request CSRF, no-cors fetch, form POST) gets 404 and no CORS headers', async () => {
  for (const [method, body] of [['GET', null], ['POST', 'type=batch'], ['OPTIONS', null]]) {
    const r = await fetch(`http://127.0.0.1:${PORT}/v0`, { method, body, headers: { origin: APP, 'content-type': 'text/plain' } })
    assert.equal(r.status, 404); assert.equal(r.headers.get('access-control-allow-origin'), null)
  }
})
test('T7 token in the query string is not accepted (path must be exactly /v0)', async () => {
  const o = await open({}, URL0 + '?token=abc'); assert.equal(o.status, 404)
})
test('T8 right Origin but no pairing: batch before hello closes with 4401', async () => {
  const o = await open(); o.ws.send(JSON.stringify({ type: 'batch', id: 'x', requests: [{ rid: 1, url: 'http://127.0.0.1:18080/' }] }))
  assert.equal(await waitClose(o), 4401)
})
test('T9 wrong pairing code is refused and code dies after 5 tries', async () => {
  await restartWithCode()
  const o = await open()
  for (let i = 0; i < 5; i++) { o.ws.send(JSON.stringify({ type: 'pair', code: '000000' === fs.readFileSync(codeFile, 'utf8') ? '111111' : '000000' })) }
  await next(o, 5)
  assert.ok(o.msgs.slice(0, 5).every(m => m.code === 'bad_code'))
  o.ws.send(JSON.stringify({ type: 'pair', code: fs.readFileSync(codeFile, 'utf8') }))   // right code, too late
  assert.equal((await next(o, 6)).code, 'no_code')
})
test('T10 right code pairs once; the same code cannot pair a second client', async () => {
  await restartWithCode()
  const { m } = await pair(); assert.equal(m.type, 'paired'); assert.ok(m.token.length >= 43)
  const o2 = await open(); o2.ws.send(JSON.stringify({ type: 'pair', code: fs.readFileSync(codeFile, 'utf8') }))
  assert.equal((await next(o2)).code, 'no_code')
})
test('T11 token works on a new connection; a wrong token closes 4401', async () => {
  await restartWithCode(); const { token } = await pair()
  const ok = await open(); ok.ws.send(JSON.stringify({ type: 'hello', token })); assert.equal((await next(ok)).type, 'welcome')
  const bad = await open(); bad.ws.send(JSON.stringify({ type: 'hello', token: token.slice(0, -2) + 'xx' })); assert.equal(await waitClose(bad), 4401)
})
test('T12 token is stored hashed, file mode 600', async () => {
  const st = fs.statSync(dir + '/store.json'); assert.equal(st.mode & 0o777, 0o600)
  const { tokens } = JSON.parse(fs.readFileSync(dir + '/store.json', 'utf8')); assert.ok(tokens.every(t => /^[0-9a-f]{64}$/.test(t)))
})
async function authed() { await restartWithCode(); const { o } = await pair(); return o }
test('T13 refuses non-http schemes and the helper\'s own port', async () => {
  const o = await authed()
  for (const url of ['file:///etc/passwd', 'ftp://x/', `http://127.0.0.1:${PORT}/v0`, `http://localhost:${PORT}/`, `http://0.0.0.0:${PORT}/`, `http://[::1]:${PORT}/`]) {
    o.msgs.length = 0; o.ws.send(JSON.stringify({ type: 'batch', id: 'b', requests: [{ rid: 1, url }] }))
    assert.equal((await next(o)).code, 'refused_target', url)
  }
})
test('T14 batch over the ceiling (1,000) is refused', async () => {
  const o = await authed(); o.msgs.length = 0
  o.ws.send(JSON.stringify({ type: 'batch', id: 'b', requests: Array.from({ length: 1001 }, (_, i) => ({ rid: i, url: 'http://127.0.0.1:18080/' })) }))
  assert.equal((await next(o)).code, 'batch_size')
})
test('T15 unpair revokes every stored token', async () => {
  await restartWithCode(); const { o, token } = await pair()
  o.ws.send(JSON.stringify({ type: 'unpair' })); await waitClose(o)
  const again = await open(); again.ws.send(JSON.stringify({ type: 'hello', token })); assert.equal(await waitClose(again), 4401)
})
test('T16 lock-out: after 20 failed attempts even a right token is refused until restart', async () => {
  await restartWithCode(); const { token } = await pair()
  for (let i = 0; i < 21; i++) { const b = await open(); b.ws.send(JSON.stringify({ type: 'hello', token: 'nope' + i })); await waitClose(b) }
  const ok = await open(); ok.ws.send(JSON.stringify({ type: 'hello', token })); assert.equal(await waitClose(ok), 4429)
})
test('F1 function: 200 requests, concurrency 200, all in flight at once against a 500 ms target', async () => {
  const o = await authed()
  await fetch('http://127.0.0.1:18080/reset')
  o.msgs.length = 0
  o.ws.send(JSON.stringify({ type: 'batch', id: 'f', concurrency: 200, requests: Array.from({ length: 200 }, (_, i) => ({ rid: i, url: 'http://127.0.0.1:18080/?ms=500' })) }))
  for (let i = 0; i < 500 && !o.msgs.find(m => m.type === 'done'); i++) await sleep(10)
  const done = o.msgs.find(m => m.type === 'done'); const stats = await (await fetch('http://127.0.0.1:18080/stats')).json()
  console.log('F1', JSON.stringify({ wallMs: done.wallMs, ok: done.ok, peak: stats.peak, spreadMs: stats.spreadMs }))
  assert.equal(done.ok, 200); assert.equal(stats.peak, 200); assert.ok(done.wallMs < 1500)
})
test('F2 abort stops a running batch', async () => {
  const o = await authed(); o.msgs.length = 0
  o.ws.send(JSON.stringify({ type: 'batch', id: 'a', concurrency: 10, requests: Array.from({ length: 100 }, (_, i) => ({ rid: i, url: 'http://127.0.0.1:18080/?ms=300' })) }))
  await sleep(100); o.ws.send(JSON.stringify({ type: 'abort', id: 'a' }))
  for (let i = 0; i < 300 && !o.msgs.find(m => m.type === 'done'); i++) await sleep(10)
  const done = o.msgs.find(m => m.type === 'done'); assert.ok(done.aborted); assert.ok(done.ok < 100)
})
