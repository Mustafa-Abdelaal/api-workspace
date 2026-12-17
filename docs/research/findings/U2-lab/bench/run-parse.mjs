// Usage: node bench/run-parse.mjs > bench/results-parse.jsonl
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
const lab = join(dirname(fileURLToPath(import.meta.url)), '..')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }
const srv = createServer((q, s) => { try { const p = join(lab, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(lab)) throw 0; s.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); s.end(readFileSync(p)) } catch { s.writeHead(404); s.end() } })
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true, protocolTimeout: 240000 })
console.error(await browser.version())
for (const fx of ['orders-50', 'orders-500', 'orders-2000', 'orders-20000']) {
  const all = []
  for (let r = 0; r < 3; r++) { const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/bench/parse.html`); all.push(await p.evaluate((fx) => window.runParse(fx), fx)); await p.close() }
  const row = { ...all[0] }; for (const k of Object.keys(row)) if (typeof row[k] === 'number') { const v = all.map((x) => x[k]).sort((a, b) => a - b); row[k] = v[1] }
  console.log(JSON.stringify(row))
}
const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/bench/parse.html`)
console.log(JSON.stringify({ bigint: await p.evaluate(() => window.bigint()) }))
await browser.close(); srv.close()
