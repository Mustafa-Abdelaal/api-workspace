/**
 * Frame budget check for Postboy's Playwright end-to-end tests (U1 research, 2026-12-17).
 * NOT wired in: copy into e2e/ when the team adopts it. Chromium only for the CPU slowdown and
 * the trace; the in-page part (rAF gaps and Long Animation Frames) runs anywhere LoAF exists.
 *
 * Usage inside a test:
 *   const probe = await startFrameProbe(page, { cpuSlowdown: 4 })
 *   await page.getByRole('button', { name: 'Send' }).click()   // the moment to judge
 *   await page.waitForTimeout(1500)
 *   const r = await probe.stop()
 *   expect(r.longFrames, JSON.stringify(r)).toBe(0)            // budget: see U1 findings
 *   expect(r.p95GapMs).toBeLessThanOrEqual(20)
 *   expect(r.mainBusyMsPerSec).toBeLessThanOrEqual(400)
 */
import type { Page } from '@playwright/test'

export interface FrameProbeResult {
  frames: number
  p95GapMs: number
  maxGapMs: number
  longFrames: number      // Long Animation Frames (over 50 ms)
  longestFrameMs: number
  mainBusyMsPerSec: number | null // renderer main thread, from the CDP trace (Chromium only)
}

export async function startFrameProbe(page: Page, { cpuSlowdown = 4 } = {}) {
  const chromium = page.context().browser()?.browserType().name() === 'chromium'
  const cdp = chromium ? await page.context().newCDPSession(page) : null
  if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuSlowdown })
  await page.evaluate(() => {
    const w = window as unknown as { __fp: { t0: number; raf: number[]; loaf: number[] } }
    w.__fp = { t0: performance.now(), raf: [], loaf: [] }
    const loop = (t: number) => { w.__fp.raf.push(t); requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    try {
      new PerformanceObserver((list) => { for (const e of list.getEntries()) w.__fp.loaf.push(e.duration) })
        .observe({ type: 'long-animation-frame' })
    } catch { /* Firefox and Safari: no LoAF; rAF gaps still work */ }
  })
  const events: { name: string; ph: string; dur?: number; tid: number; pid: number; args?: { name?: string } }[] = []
  if (cdp) {
    cdp.on('Tracing.dataCollected', (e: { value: typeof events }) => { events.push(...e.value) })
    await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] }, transferMode: 'ReportEvents' })
  }
  const started = Date.now()
  return {
    async stop(): Promise<FrameProbeResult> {
      let mainBusyMsPerSec: number | null = null
      if (cdp) {
        const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r))
        await cdp.send('Tracing.end')
        await done
        const main = new Set(events.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`))
        // Top-level tasks only: RunTask spans do not nest, so their sum is the busy time.
        const busy = events.filter((e) => e.ph === 'X' && e.name === 'RunTask' && main.has(`${e.pid}:${e.tid}`)).reduce((s, e) => s + (e.dur ?? 0), 0) / 1000
        mainBusyMsPerSec = Math.round(busy / ((Date.now() - started) / 1000))
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
      }
      const fp = await page.evaluate(() => (window as unknown as { __fp: { raf: number[]; loaf: number[] } }).__fp)
      const gaps = fp.raf.slice(1).map((t, i) => t - fp.raf[i]).sort((a, b) => a - b)
      const at = (q: number) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(q * gaps.length))] ?? 0)
      return {
        frames: gaps.length,
        p95GapMs: at(0.95),
        maxGapMs: at(1),
        longFrames: fp.loaf.length,
        longestFrameMs: Math.round(Math.max(0, ...fp.loaf)),
        mainBusyMsPerSec,
      }
    },
  }
}
