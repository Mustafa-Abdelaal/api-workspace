// Draft regression guard (S2 §7): fail when the first-load JavaScript and CSS, gzipped, grows past a budget.
// Counts only what index.html loads up front (entry script, modulepreload links, stylesheets), the same
// files a browser fetches before the first screen. No timing, so it cannot flake.
// Usage: node check-bundle-size.mjs <frontend/dist> <budget kB gzip>     e.g. node check-bundle-size.mjs frontend/dist 360
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const [dist = 'frontend/dist', budgetArg = '360'] = process.argv.slice(2)
const budgetKB = Number(budgetArg)
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
const refs = new Set()
for (const m of html.matchAll(/<(script|link)\b[^>]*>/g)) {
  const tag = m[0]
  const url = (tag.match(/\b(?:src|href)="([^"]+)"/) ?? [])[1]
  if (!url || /^(https?:)?\/\//.test(url)) continue
  const isScript = m[1] === 'script' && /\.m?js$/.test(url)
  const isPreload = /rel="modulepreload"/.test(tag)
  const isStyle = /rel="stylesheet"/.test(tag) && url.endsWith('.css')
  if (isScript || isPreload || isStyle) refs.add(url.replace(/^\.?\//, ''))
}
let total = 0
for (const ref of [...refs].sort()) {
  const kb = zlib.gzipSync(fs.readFileSync(path.join(dist, ref)), { level: 9 }).length / 1024
  total += kb
  console.log(`${kb.toFixed(1).padStart(8)} kB  ${ref}`)
}
console.log(`${total.toFixed(1).padStart(8)} kB  first load, gzip (budget ${budgetKB} kB)`)
if (refs.size === 0) { console.error('No scripts or stylesheets found in index.html'); process.exit(2) }
if (total > budgetKB) { console.error(`First load is ${(total - budgetKB).toFixed(1)} kB over budget`); process.exit(1) }
