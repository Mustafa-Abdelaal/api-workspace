// Bundles postboy-entry.ts against the Postboy frontend source with esbuild. Any module whose path
// ends in /api (the HTTP clients) is replaced by a stub that exports the same names as functions that throw.
const { build } = await import(process.argv[2] + '/node_modules/esbuild/lib/main.js')
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
const [, , esbuildDir, srcDir, entry, outfile] = process.argv
const exts = ['.ts', '.tsx', '/index.ts']
const resolveAt = (p) => { for (const e of ['', ...exts]) if (existsSync(p + e) && !p.endsWith('/') ) { try { readFileSync(p + e); return p + e } catch {} } return null }
await build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'warning',
  plugins: [{ name: 'postboy', setup(b) {
    b.onResolve({ filter: /^@\// }, (a) => {
      const p = resolveAt(join(srcDir, a.path.slice(2)))
      if (!p) return { errors: [{ text: 'cannot resolve ' + a.path }] }
      return /\/api\.tsx?$/.test(p) ? { path: p, namespace: 'stub' } : { path: p }
    })
    b.onResolve({ filter: /^\.\.?\// }, (a) => {
      if (a.namespace === 'stub') return
      const p = resolveAt(resolve(dirname(a.importer), a.path))
      if (p && /\/api\.tsx?$/.test(p) && p.startsWith(srcDir)) return { path: p, namespace: 'stub' }
    })
    b.onResolve({ filter: /^[a-z@][^:]*$/ }, (a) => (a.path.startsWith('@/') || a.path.startsWith('node:') ? undefined : { path: a.path, namespace: 'pkg' }))
    b.onLoad({ filter: /.*/, namespace: 'pkg' }, () => ({ contents: 'const f = function () { return p }; const p = new Proxy(f, { get: (t, k) => (k === "__esModule" ? false : p), apply: () => p, construct: () => p }); module.exports = p', loader: 'js' }))
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => {
      const src = readFileSync(a.path, 'utf8')
      const names = new Set([...src.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+(\w+)/g)].map((m) => m[1]))
      return { contents: [...names].map((n) => `export const ${n} = () => { throw new Error('stubbed: ${n}') }`).join('\n'), loader: 'js' }
    })
  } }],
})
console.log('built', outfile)
