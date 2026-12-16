const { app, net, session } = require('electron'); const undici = require('undici'); const fs = require('fs'); const tls = require('tls')
const http = require('http')
app.whenReady().then(async () => {
  const out = {}
  // 1. GET with a body
  const echo = http.createServer((q, s) => { let n = 0; q.on('data', c => n += c.length); q.on('end', () => s.end(`${q.method} body=${n}`)) }).listen(18090)
  await new Promise(r => setTimeout(r, 200))
  try { const r = await undici.request('http://127.0.0.1:18090/', { method: 'GET', body: 'hello' }); out.undiciGetWithBody = await r.body.text() } catch (e) { out.undiciGetWithBody = 'ERR ' + e.message }
  try { const r = await fetch('http://127.0.0.1:18090/', { method: 'GET', body: 'hello' }); out.nodeFetchGetWithBody = await r.text() } catch (e) { out.nodeFetchGetWithBody = 'ERR ' + e.message }
  out.electronNetGetWithBody = await new Promise(ok => { const rq = net.request({ method: 'GET', url: 'http://127.0.0.1:18090/' }); rq.on('response', rs => { let b = ''; rs.on('data', c => b += c); rs.on('end', () => ok(b)) }); rq.on('error', e => ok('ERR ' + e.message)); rq.write('hello'); rq.end() })
  // 2. HTTP/2 multiplexing to a self-signed host, 200 at once over how many connections?
  await fetch('http://127.0.0.1:18443/reset').catch(()=>{})
  const ca = fs.readFileSync(__dirname + '/cert.pem')
  const a = new undici.Agent({ allowH2: true, connect: { ca } })
  await undici.request('https://localhost:18443/reset', { dispatcher: a }).then(r => r.body.text())
  const vs = await Promise.all(Array.from({ length: 200 }, (_, i) => undici.request(`https://localhost:18443/d?ms=300&i=${i}`, { dispatcher: a }).then(r => r.body.text())))
  out.undiciH2 = { versions: [...new Set(vs)], stats: JSON.parse(await (await undici.request('https://localhost:18443/stats', { dispatcher: a })).body.text()) }
  await a.close()
  // 3. self-signed without the ca: refused, and the error code we would branch on
  try { await undici.request('https://localhost:18443/stats') } catch (e) { out.selfSignedError = e.code || e.message }
  // 4. system proxy as Chromium resolves it
  out.resolveProxy = await session.defaultSession.resolveProxy('https://example.com')
  // 5. interceptors present
  out.interceptors = Object.keys(undici.interceptors)
  out.systemCAcount = tls.getCACertificates('system').length
  console.log(JSON.stringify(out, null, 1)); echo.close(); app.quit()
})
