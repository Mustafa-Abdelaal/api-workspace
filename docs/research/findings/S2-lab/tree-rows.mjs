// L1: cost of a sidebar of N endpoint rows in plain DOM (no React), with and without
// `content-visibility: auto`. Each row copies the shape of EndpointRow.tsx: a row div, a
// drag-handle span with an SVG icon, a method badge, a treeitem button with the name, and a
// hover cluster of three icon buttons (about 30 nodes). React's own cost comes on top.
// Usage: node tree-rows.mjs [runs]
import { launch } from './launch.mjs'

const RUNS = Number(process.argv[2] ?? 5)
const SIZES = [100, 1000, 5000]
const MODES = ['plain', 'content-visibility']

const page_fn = (n, mode) => {
  const icon = () => '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/></svg>'
  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  const row = (i) => `<div class="row" data-tree-row="r${i}"${mode === 'content-visibility' ? ' style="content-visibility:auto;contain-intrinsic-size:auto 28px"' : ''}>`
    + `<span class="grip" aria-label="Drag endpoint ${i}">${icon()}</span>`
    + `<span class="badge m${i % 5}">${methods[i % 5]}</span>`
    + `<button role="treeitem" aria-level="2" tabindex="-1" class="name"><span class="label">Orders ${i} · list the orders of a seller</span><span class="path">/api/v1/sellers/{seller}/orders/${i}</span></button>`
    + `<span class="hover"><button aria-label="Rename">${icon()}</button><button aria-label="Duplicate">${icon()}</button><button aria-label="More">${icon()}</button></span>`
    + `</div>`
  const html = Array.from({ length: n }, (_, i) => row(i)).join('')
  const tree = document.getElementById('tree')
  const t0 = performance.now()
  tree.innerHTML = html
  void tree.offsetHeight // force style + layout of everything
  const t1 = performance.now()
  // A theme switch: one class on the root restyles every row.
  document.documentElement.classList.toggle('dark')
  void tree.offsetHeight
  const t2 = performance.now()
  // A filter keystroke that hides half the rows.
  tree.querySelectorAll('.row').forEach((r, i) => { if (i % 2) r.hidden = true })
  void tree.offsetHeight
  const t3 = performance.now()
  return { insertAndLayoutMs: t1 - t0, restyleMs: t2 - t1, filterHalfMs: t3 - t2, nodes: document.getElementsByTagName('*').length }
}

const css = `
  body{font:12px system-ui;margin:0} #tree{height:800px;overflow:auto;width:256px}
  .row{position:relative;min-height:28px;padding:2px 4px;display:flex;align-items:center;gap:4px;border-radius:2px}
  .row:hover{background:#eee} .dark .row{color:#ddd;background:#111} .grip{width:24px;height:24px;display:flex;align-items:center;justify-content:center;opacity:0}
  .row:hover .grip{opacity:1} .badge{font:600 10px monospace;padding:0 4px} .m0{color:#16a34a}.m1{color:#ca8a04}.m2{color:#2563eb}.m3{color:#9333ea}.m4{color:#dc2626}
  .name{flex:1;min-width:56px;display:flex;flex-direction:column;text-align:left;background:none;border:0;padding:0;overflow:hidden}
  .label,.path{white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .path{color:#888;font-size:10px}
  .hover{display:flex;gap:2px;opacity:0} .row:hover .hover{opacity:1} .hover button{width:20px;height:20px;border:0;background:none}`

const browser = await launch()
const out = []
for (const n of SIZES) {
  for (const mode of MODES) {
    const samples = []
    for (let r = 0; r < RUNS; r++) {
      const page = await browser.newPage()
      await page.setViewport({ width: 1280, height: 900 })
      await page.setContent(`<!doctype html><style>${css}</style><div id="tree" role="tree"></div>`)
      const cdp = await page.createCDPSession()
      await cdp.send('Performance.enable')
      const res = await page.evaluate(page_fn, n, mode)
      const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
      res.jsHeapMB = m.JSHeapUsedSize / 1048576
      res.domNodes = m.Nodes
      samples.push(res)
      await page.close()
    }
    const med = (k) => { const v = samples.map((s) => s[k]).sort((a, b) => a - b); return +v[Math.floor(v.length / 2)].toFixed(1) }
    const row = { test: 'tree-rows', rows: n, mode, runs: RUNS, insertAndLayoutMs: med('insertAndLayoutMs'), restyleMs: med('restyleMs'), filterHalfMs: med('filterHalfMs'), elements: samples[0].nodes, domNodes: samples[0].domNodes }
    out.push(row)
    console.log(JSON.stringify(row))
  }
}
await browser.close()
