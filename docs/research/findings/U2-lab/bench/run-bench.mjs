// Drives bench/index.html in headless Chromium (the @sparticuz/chromium build) and prints JSON lines.
// Usage: node bench/run-bench.mjs > bench/results-tree.jsonl
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
const lab = join(dirname(fileURLToPath(import.meta.url)), '..')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2' }
const srv = createServer((q, s) => { try { const p = join(lab, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(lab)) throw 0; s.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); s.end(readFileSync(p)) } catch { s.writeHead(404); s.end() } })
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const port = srv.address().port
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, '--enable-precise-memory-info', '--js-flags=--expose-gc'], headless: true, protocolTimeout: 600000 })
const cases = [
  ['nested', 'orders-50', Infinity, 'expandAll'], ['flat', 'orders-50', Infinity, 'expandAll'],
  ['nested', 'orders-500', 2, 'expandAll'], ['flat', 'orders-500', 2, 'expandAll'],
  ['nested', 'orders-2000', 2, 'expandAll'], ['flat', 'orders-2000', 2, 'expandAll'],
  ['nested', 'orders-20000', 2, null], ['flat', 'orders-20000', 2, 'expandAll'],
]
const runs = Number(process.env.RUNS ?? 3)
console.error(await browser.version())
for (const [mode, fx, depth, action] of cases) {
  const all = []
  for (let r = 0; r < runs; r++) {
    const page = await browser.newPage(); await page.setViewport({ width: 900, height: 700 })
    await page.goto(`http://127.0.0.1:${port}/bench/index.html`)
    const res = await page.evaluate(async (fx, mode, depth, action) => {
      const text = JSON.stringify(await (await fetch(`/fixtures/${fx}.json`)).json()) // minified, as Laravel sends it
      const out = await window.bench(mode, text, depth === null ? Infinity : depth, action)
      out.fixture = fx; out.body_kb = Math.round(new TextEncoder().encode(text).length / 1024); return out
    }, fx, mode, depth === Infinity ? null : depth, action)
    all.push(res); await page.close()
  }
  const med = (k) => { const v = all.map((x) => x[k]).filter((x) => x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : undefined }
  const row = { ...all[0] }; for (const k of Object.keys(row)) if (typeof row[k] === 'number') row[k] = med(k)
  row.runs = runs; console.log(JSON.stringify(row))
}
await browser.close(); srv.close()
