// W1 lab: can a gate measure animation smoothness in headless Chromium?
// Loads a page, waits, then records requestAnimationFrame intervals and Long Animation Frames (LoAF) for N seconds,
// at CPU throttle 1x and 4x, R repeats each. Optional "heavy" mode burns X ms of main thread per frame (a stand-in
// for a costly effect) to check the metric moves when a regression is real.
// Needs puppeteer-core and @sparticuz/chromium installed in $W1_TOOLS (default: the current folder).
// Usage: node frame-probe.mjs <url> [seconds=5] [repeats=5] [burnMs=0]
import { createRequire } from 'node:module'
const req = createRequire((process.env.W1_TOOLS ?? process.cwd()) + '/package.json')
const puppeteer = await import(req.resolve('puppeteer-core')).then((m) => m.default)
const chromium = await import(req.resolve('@sparticuz/chromium')).then((m) => m.default)

const [url, secs = '5', reps = '5', burn = '0'] = process.argv.slice(2)
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: 'shell' })
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
const out = []
for (const rate of [1, 4]) {
  for (let r = 0; r < Number(reps); r++) {
    const page = await browser.newPage()
    await page.setViewport({ width: 1440, height: 900 })
    const cdp = await page.createCDPSession()
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {})
    await new Promise((res) => setTimeout(res, 1500))
    const m = await page.evaluate(async (ms, burnMs) => {
      const gaps = []; const loaf = []
      const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => loaf.push(e.duration)))
      try { po.observe({ type: 'long-animation-frame', buffered: false }) } catch {}
      let last = performance.now(); const end = last + ms
      await new Promise((done) => {
        const tick = (t) => {
          gaps.push(t - last); last = t
          if (burnMs > 0) { const s = performance.now(); while (performance.now() - s < burnMs) {} }
          if (t < end) requestAnimationFrame(tick); else done()
        }
        requestAnimationFrame(tick)
      })
      po.disconnect()
      return { gaps: gaps.slice(1), loaf, canvases: document.querySelectorAll('canvas').length }
    }, Number(secs) * 1000, Number(burn))
    const g = m.gaps
    out.push({ rate, rep: r, frames: g.length, fps: +(g.length / Number(secs)).toFixed(1), p50: +pct(g, 0.5).toFixed(1),
      p95: +pct(g, 0.95).toFixed(1), over33ms: g.filter((x) => x > 33.4).length, loafCount: m.loaf.length,
      loafTotalMs: Math.round(m.loaf.reduce((a, b) => a + b, 0)), canvases: m.canvases, burnMs: Number(burn) })
    await page.close()
  }
}
await browser.close()
for (const o of out) console.log(JSON.stringify(o))
