// Prints every result line as one Markdown table per scenario (results/SUMMARY.md).
import fs from 'node:fs'
let out = '# U1 lab results\n\nOne row per run. ms/s = milliseconds of thread time per second of wall time (1000 = one thread fully busy). ALL = main + GPU process + compositor + display compositor. Chromium 158.0.8127.0 headless shell, SwiftShader (no GPU), 1440x900, Linux VM with 4 cores, 2026-12-17.\n'
for (const f of fs.readdirSync('results').filter((f) => f.endsWith('.jsonl')).sort()) {
  const rows = fs.readFileSync(`results/${f}`, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  out += `\n## ${f.replace('.jsonl', '')}\n\n| variant | CPU | rAF fps | rAF p95 ms | main ms/s | script | style | layout | paint | raster ms/s | ALL ms/s | layouts/s | paints/s | LoAF n / max ms |\n|:--|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|\n`
  for (const r of rows) out += `| ${r.variant} | ${r.cpu}x | ${r.page.rafFps} | ${r.page.rafP95} | ${r.mainMsPerSec.total} | ${r.mainMsPerSec.script} | ${r.mainMsPerSec.style} | ${r.mainMsPerSec.layout} | ${r.mainMsPerSec.paint} | ${r.rasterMsPerSec} | ${r.cpuMsPerSec} | ${r.counts.LayoutPerSec} | ${r.counts.PaintPerSec} | ${r.page.loafCount} / ${r.page.loafMaxMs} |\n`
}
fs.writeFileSync('results/SUMMARY.md', out)
