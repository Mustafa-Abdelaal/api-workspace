// L2 + L3: what a 5 MB and a 50 MB JSON response cost in the page, step by step, and what
// localStorage takes. Serves the bodies from a local Node server so `fetch().text()` is real.
// Usage: node big-response.mjs [runs]
import http from 'node:http'
import { launch } from './launch.mjs'

const RUNS = Number(process.argv[2] ?? 3)
function makeBody(targetBytes) {
  // An orders list: nested objects, strings, numbers, booleans, like a typical API page.
  const item = (i) => ({ id: `01JD${String(i).padStart(22, '0')}`, number: `ORD-${i}`, status: ['new', 'paid', 'shipped'][i % 3], total: { amount: (i * 7.31).toFixed(2), currency: 'EGP' }, customer: { id: i * 13, name: `Customer ${i}`, email: `c${i}@example.com`, phone: '+20100000000' }, items: [{ sku: `SKU-${i}-A`, qty: i % 5 + 1, price: 19.5 }, { sku: `SKU-${i}-B`, qty: 1, price: 250 }], paid: i % 2 === 0, created_at: '2026-12-17T10:00:00Z' })
  const one = JSON.stringify(item(1)).length + 1
  const n = Math.ceil(targetBytes / one)
  return JSON.stringify({ data: Array.from({ length: n }, (_, i) => item(i)), meta: { total: n } })
}
const bodies = { '5mb': makeBody(5 * 1024 * 1024), '50mb': makeBody(50 * 1024 * 1024) }
const server = http.createServer((req, res) => {
  const key = req.url.slice(1)
  if (bodies[key]) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(bodies[key]); return }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><pre id="out"></pre>')
}).listen(0)
const base = `http://127.0.0.1:${server.address().port}`

const pageFn = async (url) => {
  const r = {}
  let t = performance.now()
  const res = await fetch(url)
  const text = await res.text()
  r.fetchTextMs = performance.now() - t
  r.chars = text.length
  t = performance.now(); const bytes = new TextEncoder().encode(text).length; r.textEncoderByteCountMs = performance.now() - t; r.bytes = bytes
  t = performance.now(); const v = JSON.parse(text); r.jsonParseMs = performance.now() - t
  t = performance.now(); const pretty = JSON.stringify(v, null, 2); r.prettyStringifyMs = performance.now() - t; r.prettyChars = pretty.length
  t = performance.now(); r.prettyLines = pretty.split('\n').length; r.splitLinesMs = performance.now() - t
  // What a syntax-highlighted Pretty view needs: one element per token (key, string, number, punctuation run).
  t = performance.now(); r.highlightTokens = (pretty.match(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?|true|false|null/g) ?? []).length; r.tokenizeMs = performance.now() - t
  // The cheapest possible view: the whole pretty text as one text node.
  const pre = document.getElementById('out')
  t = performance.now(); pre.textContent = pretty; void pre.offsetHeight; r.preTextLayoutMs = performance.now() - t
  pre.textContent = ''
  // Masking secrets before saving to History: five split/join passes over the body.
  t = performance.now(); let masked = text; for (const s of ['c1@example.com', 'Customer 7', 'SKU-9-A', '+20100000000', 'ORD-12']) masked = masked.split(s).join('[redacted]'); r.maskFivePassesMs = performance.now() - t
  // The History POST body: the response body as a JSON string inside the payload.
  t = performance.now(); const payload = JSON.stringify({ response_body: masked, method: 'GET' }); r.historyPayloadStringifyMs = performance.now() - t; r.historyPayloadChars = payload.length
  // localStorage: the scratchpad journal is one key holding 50 entries with bodies.
  localStorage.clear()
  t = performance.now()
  try { localStorage.setItem('request-journal', JSON.stringify({ state: { entries: [{ response: { body: text } }] }, version: 0 })); r.localStorageWrite = 'ok' } catch (e) { r.localStorageWrite = e.name }
  r.localStorageWriteMs = performance.now() - t
  localStorage.clear()
  return r
}

const quotaFn = () => {
  localStorage.clear()
  const chunk = 'x'.repeat(1024 * 1024 / 2) // 0.5 Mi chars
  let n = 0
  try { for (;;) { localStorage.setItem('k' + n, chunk); n++ } } catch (e) { /* full */ }
  // fill the last half megabyte in 1 Ki steps
  let extra = 0
  try { for (;;) { localStorage.setItem('e' + extra, 'x'.repeat(1024)); extra++ } } catch (e) { /* full */ }
  localStorage.clear()
  const timings = {}
  for (const mib of [0.5, 1, 2, 4]) {
    const s = 'y'.repeat(mib * 1024 * 1024)
    const t = performance.now(); localStorage.setItem('t', s); timings[`setItem_${mib}Mi_chars_ms`] = +(performance.now() - t).toFixed(2)
    const t2 = performance.now(); const back = localStorage.getItem('t'); timings[`getItem_${mib}Mi_chars_ms`] = +(performance.now() - t2).toFixed(2); void back
    localStorage.removeItem('t')
  }
  return { quotaChars: n * chunk.length + extra * 1024, ...timings }
}

const browser = await launch()
for (const key of ['5mb', '50mb']) {
  const samples = []
  for (let i = 0; i < RUNS; i++) {
    const page = await browser.newPage()
    await page.goto(base + '/')
    const cdp = await page.createCDPSession(); await cdp.send('Performance.enable')
    const r = await page.evaluate(pageFn, base + '/' + key)
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
    r.jsHeapUsedMB = +(m.JSHeapUsedSize / 1048576).toFixed(0)
    samples.push(r)
    await page.close()
  }
  const med = {}
  for (const k of Object.keys(samples[0])) {
    const vals = samples.map((s) => s[k])
    med[k] = typeof vals[0] === 'number' ? +vals.sort((a, b) => a - b)[Math.floor(vals.length / 2)].toFixed(1) : vals[0]
  }
  console.log(JSON.stringify({ test: 'big-response', body: key, runs: RUNS, ...med }))
}
{
  const page = await browser.newPage(); await page.goto(base + '/')
  console.log(JSON.stringify({ test: 'localStorage', ...(await page.evaluate(quotaFn)) }))
  await page.close()
}
await browser.close(); server.close()
