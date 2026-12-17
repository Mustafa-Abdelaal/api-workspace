// Frame measurement for one page in Chromium, through the DevTools protocol.
// Counts frames the way DevTools' Frames track does (PipelineReporter states), main-thread
// work by kind, raster work, and Long Animation Frames, while the page runs for `ms`.
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

export async function launch() {
  return puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: 'shell' })
}

const CATEGORIES = [
  'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame',
  'benchmark', 'cc', 'viz', 'gpu', 'blink', 'loading',
]

const MAIN = {
  script: ['FunctionCall', 'FireAnimationFrame', 'EvaluateScript', 'TimerFire', 'EventDispatch', 'v8.callFunction', 'RunMicrotasks'],
  style: ['UpdateLayoutTree', 'RecalculateStyles'],
  layout: ['Layout'],
  paint: ['Paint', 'PrePaint', 'Layerize', 'PaintImage'],
  commit: ['Commit'],
}

/** Sums durations of complete events of the given names on the given thread, without double counting nesting. */
function busy(events, names) {
  const spans = events.filter((e) => names.includes(e.name) && e.ph === 'X' && e.dur).map((e) => [e.ts, e.ts + e.dur]).sort((a, b) => a[0] - b[0])
  let total = 0, end = -Infinity
  for (const [s, f] of spans) {
    if (f <= end) continue
    total += f - Math.max(s, end)
    end = f
  }
  return total / 1000
}

export function analyse(traceFile, seconds) {
  const events = JSON.parse(fs.readFileSync(traceFile)).traceEvents
  const threadNames = new Map()
  for (const e of events) if (e.name === 'thread_name') threadNames.set(`${e.pid}:${e.tid}`, e.args.name)
  const byThread = (pred) => events.filter((e) => pred(threadNames.get(`${e.pid}:${e.tid}`) ?? ''))
  const main = byThread((n) => n === 'CrRendererMain')
  // This build rasterises out of process, on the GPU thread (SwiftShader here), not on tile workers.
  const gpu = byThread((n) => n === 'Chrome_InProcGpuThread' || n === 'CrGpuMain' || n.startsWith('CompositorTileWorker'))
  const comp = byThread((n) => n === 'Compositor')
  const viz = byThread((n) => n === 'VizCompositorThread')
  const frames = {}
  for (const e of events) {
    if (e.name !== 'PipelineReporter' || e.ph !== 'b') continue
    const fr = e.args?.frame_reporter ?? e.args?.chrome_frame_reporter
    if (!fr || fr.layer_tree_host_id === undefined) continue
    frames[fr.state] = (frames[fr.state] ?? 0) + 1
  }
  const per = (x) => +(x / seconds).toFixed(1)
  const out = { frames: {}, mainMsPerSec: {}, counts: {} }
  for (const [k, v] of Object.entries(frames)) out.frames[k.replace('STATE_', '')] = per(v)
  for (const [k, names] of Object.entries(MAIN)) out.mainMsPerSec[k] = per(busy(main, names))
  out.mainMsPerSec.total = per(busy(main, ['RunTask', 'ThreadControllerImpl::RunTask']))
  out.rasterMsPerSec = per(busy(gpu, ['RendererRasterWorker', 'RasterTask']))
  out.gpuMsPerSec = per(busy(gpu, ['RunTask', 'ThreadControllerImpl::RunTask', 'TaskGraphRunner::RunTask']))
  out.compositorMsPerSec = per(busy(comp, ['RunTask', 'ThreadControllerImpl::RunTask']))
  out.vizMsPerSec = per(busy(viz, ['RunTask', 'ThreadControllerImpl::RunTask']))
  out.cpuMsPerSec = +(out.mainMsPerSec.total + out.gpuMsPerSec + out.compositorMsPerSec + out.vizMsPerSec).toFixed(1)
  for (const n of ['Layout', 'Paint', 'UpdateLayoutTree']) out.counts[n + 'PerSec'] = per(events.filter((e) => e.name === n && e.ph === 'X').length)
  out.counts.RasterPerSec = per(gpu.filter((e) => e.name === 'RendererRasterWorker' && e.ph === 'X').length)
  out.presentedPerSec = per((frames.STATE_PRESENTED_ALL ?? 0) + (frames.STATE_PRESENTED_PARTIAL ?? 0))
  const drawn = (frames.STATE_PRESENTED_ALL ?? 0) + (frames.STATE_PRESENTED_PARTIAL ?? 0)
  const wanted = drawn + (frames.STATE_DROPPED ?? 0)
  out.droppedPct = wanted ? +((100 * (frames.STATE_DROPPED ?? 0)) / wanted).toFixed(1) : 0
  out.partialPct = wanted ? +((100 * (frames.STATE_PRESENTED_PARTIAL ?? 0)) / wanted).toFixed(1) : 0
  return out
}

/** Page-side recorder: rAF intervals and Long Animation Frames. Installed before load. */
export const RECORDER = `
  window.__u1 = { raf: [], loaf: [] };
  (function loop(t) { window.__u1.raf.push(t); requestAnimationFrame(loop) })(performance.now());
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__u1.loaf.push({ t: e.startTime, d: e.duration, b: e.blockingDuration, r: e.renderStart - e.startTime, s: e.styleAndLayoutStart - e.startTime }) }).observe({ type: 'long-animation-frame', buffered: true }) } catch {}
`

export function pageStats(rec, fromMs) {
  const raf = rec.raf.filter((t) => t >= fromMs)
  const gaps = raf.slice(1).map((t, i) => t - raf[i]).sort((a, b) => a - b)
  const q = (p) => +(gaps[Math.min(gaps.length - 1, Math.floor(p * gaps.length))] ?? 0).toFixed(1)
  const span = (raf.at(-1) - raf[0]) / 1000
  return {
    rafFps: +((raf.length - 1) / span).toFixed(1),
    rafP50: q(0.5), rafP95: q(0.95), rafMax: q(1),
    rafOver25msPct: +((100 * gaps.filter((g) => g > 25).length) / gaps.length).toFixed(1),
    loafCount: rec.loaf.filter((l) => l.t >= fromMs).length,
    loafMaxMs: +Math.max(0, ...rec.loaf.filter((l) => l.t >= fromMs).map((l) => l.d)).toFixed(0),
  }
}

/**
 * Opens `url`, waits `warmMs`, runs `during(page)` (fire-and-forget actions) while tracing `ms`.
 * cpu: CPU slowdown factor (1 = none).
 */
export async function measure(browser, url, { ms = 4000, warmMs = 1500, cpu = 1, viewport = { width: 1440, height: 900 }, during, setup } = {}) {
  const page = await browser.newPage()
  await page.setViewport(viewport)
  await page.evaluateOnNewDocument(RECORDER)
  const cdp = await page.createCDPSession()
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  await page.goto(url, { waitUntil: 'load' })
  if (setup) await setup(page)
  await new Promise((r) => setTimeout(r, warmMs))
  const traceFile = `/tmp/u1-trace-${process.pid}-${Date.now()}.json`
  const t0 = await page.evaluate(() => performance.now())
  await page.tracing.start({ path: traceFile, categories: CATEGORIES })
  const work = during ? during(page) : Promise.resolve()
  await new Promise((r) => setTimeout(r, ms))
  await work
  await page.tracing.stop()
  const rec = await page.evaluate(() => window.__u1)
  rec.loaf = rec.loaf ?? []
  const result = { ...analyse(traceFile, ms / 1000), page: pageStats(rec, t0) }
  fs.unlinkSync(traceFile)
  await page.close()
  return result
}
