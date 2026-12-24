// Proves the dark stage's field is hidden: samples the warp canvas's alpha on a 7 px grid.
// 255 everywhere means nothing under the canvas (grid, nebulas, rings, stars, gradient) can show.
import { launch } from './lib/measure.mjs'
const b = await launch(); const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 })
await p.goto('http://127.0.0.1:8090/duelist.html?mode=today')
for (const wait of [200, 1000, 3000]) { await new Promise((r) => setTimeout(r, wait)); console.log(JSON.stringify(await p.evaluate(() => window.minAlpha()))) }
await b.close()
