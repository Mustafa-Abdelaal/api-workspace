// Runs one scenario's variants at 1x and 4x CPU and appends one JSON line per run to results/<scenario>.jsonl.
// Usage: node run.mjs <scenario> [--cpu=1,4] [--ms=4000]
import { launch, measure } from './lib/measure.mjs'
import fs from 'node:fs'
const B = 'http://127.0.0.1:8090'
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1]
const SCEN = {
  reveal: ['width', 'overlay', 'clip'].map((m) => [m, `${B}/reveal.html?mode=${m}`]),
  pulse: ['a', 'b'].map((m) => [m === 'a' ? 'box-shadow' : 'pseudo-opacity-scale', `${B}/pulse.html?mode=${m}`]),
  svg: ['none', 'div-linear', 'g-linear', 'g-steps', 'g-opacity', 'dash-linear', 'dash-steps', 'fill'].map((m) => [m, `${B}/svg.html?mode=${m}`]),
  idle: [['empty', 'spinners=0'], ['1-spinner', 'spinners=1'], ['1-pulse', 'pulses=1'], ['16-spinners', 'spinners=16'], ['16-spin-4-pulse', 'spinners=16&pulses=4'], ['idle-canvas', 'canvas=1']].map(([n, q]) => [n, `${B}/idle.html?${q}`]),
}
const name = process.argv[2]
const extra = (await import(`./scenarios/${name}.mjs`).catch(() => null))?.default
const variants = extra?.variants ?? SCEN[name]
const cpus = arg('cpu', '1,4').split(',').map(Number)
const ms = Number(arg('ms', 4000))
const browser = await launch()
const out = fs.createWriteStream(`results/${name}.jsonl`, { flags: 'a' })
for (const cpu of cpus) for (const [variant, url, opts] of variants) {
  const r = await measure(browser, url, { cpu, ms, ...(extra?.opts ?? {}), ...(opts ?? {}) })
  const line = { scenario: name, variant, cpu, at: new Date().toISOString(), ...r }
  out.write(JSON.stringify(line) + '\n')
  const f = r.frames
  console.log(`${variant.padEnd(22)} cpu${cpu} fps=${r.page.rafFps} p95=${r.page.rafP95} drop=${r.droppedPct}% main=${r.mainMsPerSec.total}ms/s (scr ${r.mainMsPerSec.script} sty ${r.mainMsPerSec.style} lay ${r.mainMsPerSec.layout} pnt ${r.mainMsPerSec.paint}) raster=${r.rasterMsPerSec} gpu=${r.gpuMsPerSec} comp=${r.compositorMsPerSec} viz=${r.vizMsPerSec} ALL=${r.cpuMsPerSec} pres/s=${r.presentedPerSec} paints/s=${r.counts.PaintPerSec} rasters/s=${r.counts.RasterPerSec} layouts/s=${r.counts.LayoutPerSec} loaf=${r.page.loafCount}/${r.page.loafMaxMs}`)
}
out.end(); await browser.close()
