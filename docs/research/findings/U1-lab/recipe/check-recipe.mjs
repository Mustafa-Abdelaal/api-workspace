// Runs the recipe's CDP and in-page steps through puppeteer (same protocol calls as frameBudget.ts),
// to check the numbers come out sane without installing Playwright. Usage: node recipe/check-recipe.mjs <url>
import { launch } from '../lib/measure.mjs'
const b = await launch(); const page = await b.newPage(); await page.setViewport({ width: 1440, height: 900 })
await page.goto(process.argv[2]); await new Promise((r) => setTimeout(r, 1500))
const cdp = await page.createCDPSession()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
await page.evaluate(() => {
  window.__fp = { raf: [], loaf: [] }
  const loop = (t) => { window.__fp.raf.push(t); requestAnimationFrame(loop) }; requestAnimationFrame(loop)
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__fp.loaf.push(e.duration) }).observe({ type: 'long-animation-frame' })
})
const events = []
cdp.on('Tracing.dataCollected', (e) => events.push(...e.value))
await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] }, transferMode: 'ReportEvents' })
const t0 = Date.now(); await new Promise((r) => setTimeout(r, 4000))
const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done
const main = new Set(events.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`))
const busy = events.filter((e) => e.ph === 'X' && e.name === 'RunTask' && main.has(`${e.pid}:${e.tid}`)).reduce((s, e) => s + (e.dur ?? 0), 0) / 1000
const fp = await page.evaluate(() => window.__fp)
const gaps = fp.raf.slice(1).map((t, i) => t - fp.raf[i]).sort((a, b) => a - b)
console.log(JSON.stringify({ url: process.argv[2], frames: gaps.length, p95GapMs: Math.round(gaps[Math.floor(0.95 * gaps.length)]), longFrames: fp.loaf.length, longestFrameMs: Math.round(Math.max(0, ...fp.loaf)), mainBusyMsPerSec: Math.round(busy / ((Date.now() - t0) / 1000)) }))
await b.close()
