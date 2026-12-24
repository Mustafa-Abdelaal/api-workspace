import type { ScenarioThreadResult } from '@/types/scenario'

/**
 * Minimum settled-thread sample size before the correlation signal is trusted — below
 * this, a handful of setup-step threads can produce a spurious strong correlation by
 * chance. Chosen well under typical concurrency-demo scale (Phase 6's own 50-thread
 * canonical example) while still excluding small sequential/setup suites entirely.
 */
const MIN_SAMPLE_SIZE = 5

/**
 * How much longer the slowest thread must take than the fastest, so a drift of a few milliseconds in
 * thread order does not raise the warning. A request that waited for a similar one takes about twice
 * as long, hence a value below 2. The U4 lab runs (docs/research/findings/U4-lab) fit it, but they
 * used a loopback server with a fixed delay: a remote server's times vary more, so parallel requests
 * can pass 1.5× there, and a short wait can stay under it.
 */
const MIN_SLOWDOWN = 1.5

/** Pearson correlation coefficient. Returns 0 when either series has zero variance. */
function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length
  const meanX = xs.reduce((sum, x) => sum + x, 0) / n
  const meanY = ys.reduce((sum, y) => sum + y, 0) / n

  let covariance = 0
  let varianceX = 0
  let varianceY = 0
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX
    const dy = ys[i] - meanY
    covariance += dx * dy
    varianceX += dx * dx
    varianceY += dy * dy
  }

  if (varianceX === 0 || varianceY === 0) return 0
  return covariance / Math.sqrt(varianceX * varianceY)
}

/**
 * Heuristic for requests that waited for each other: `durationMs` then grows with `threadIndex`,
 * because each thread's time includes the wait for the ones before it. The wait can be anywhere (the
 * browser's connections per host, a single-worker dev server, a lock in the API), so callers must
 * not name a cause. Overlapping requests can show it too, when the server slows down under load.
 *
 * Not proof either way: a run sent through the relay reports the server's own durations, which leave
 * out the browser's queue. A disclosure signal, not a gate; callers must not block or fail a run on it.
 */
export function detectLikelySerializedExecution(threads: ScenarioThreadResult[]): boolean {
  const settled = threads.filter((t) => t.durationMs !== null)
  if (settled.length < MIN_SAMPLE_SIZE) return false

  const xs = settled.map((t) => t.threadIndex)
  const ys = settled.map((t) => t.durationMs as number)
  return Math.max(...ys) >= MIN_SLOWDOWN * Math.min(...ys) && pearsonCorrelation(xs, ys) > 0.6
}
