// Static server for the U1 lab. Serves ./pages, and the real Sakuga engine from the repo with
// TypeScript types stripped (node:module stripTypeScriptTypes), resolving extensionless imports.
// Usage: node server.mjs <repo-frontend-src-dir> [port]
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import { PATCHES, SHAKE_PATCH } from './patches/engine-after.mjs'

const SRC = path.resolve(process.argv[2] ?? '../api-workspace/frontend/src')
const PORT = Number(process.argv[3] ?? 8090)
const PAGES = path.resolve('pages')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' }

function sakuga(rel, after = false) {
  let file = path.join(SRC, 'lib/sakuga', rel)
  if (!file.startsWith(path.join(SRC, 'lib/sakuga'))) return null
  if (!fs.existsSync(file) && fs.existsSync(file + '.ts')) file += '.ts'
  if (!fs.existsSync(file)) return null
  let source = fs.readFileSync(file, 'utf8')
  if (after && file.endsWith('/engine.ts')) for (const [from, to] of PATCHES) {
    if (!source.includes(from)) throw new Error('patch no longer applies: ' + from.slice(0, 60))
    source = source.replace(from, to)
  }
  if (after === 'waapi' && file.endsWith('/engine.ts')) { if (!source.includes(SHAKE_PATCH[0])) throw new Error('shake patch'); source = source.replace(SHAKE_PATCH[0], SHAKE_PATCH[1]) }
  if (after === 'scale1' && file.endsWith('/engine.ts')) source = source.replace('const MAX_CANVAS_SCALE = 1.25', 'const MAX_CANVAS_SCALE = 1')
  let code = stripTypeScriptTypes(source, { mode: 'strip' })
  // Extensionless relative imports stay extensionless; the server resolves them.
  // Optional engine patches for the "after" variant, applied as exact text replacements.
  return code
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  const m = url.pathname.match(/^\/sakuga(-after|-scale1|-waapi)?\//)
  if (m) {
    const code = sakuga(url.pathname.slice(m[0].length), m[1] ? m[1].slice(1) : false)
    if (code === null) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' })
    return res.end(code)
  }
  const file = path.join(PAGES, url.pathname === '/' ? 'index.html' : url.pathname)
  if (!file.startsWith(PAGES) || !fs.existsSync(file)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
  fs.createReadStream(file).pipe(res)
}).listen(PORT, '127.0.0.1', () => console.log(`u1-lab on http://127.0.0.1:${PORT} (sakuga from ${SRC})`))
