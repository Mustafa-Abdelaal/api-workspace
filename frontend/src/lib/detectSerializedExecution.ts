import type { ScenarioThreadResult } from '@/types/scenario'

/**
 * Minimum settled-thread sample size before the correlation signal is trusted — below
 * this, a handful of setup-step threads can produce a spurious strong correlation by
 * chance. Chosen well under typical concurrency-demo scale (Phase 6's own 50-thread
 * canonical example) while still excluding small sequential/setup suites entirely.
 */
const MIN_SAMPLE_SIZE = 5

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
 * Heuristic for the `php artisan serve` single-worker-fallback signature documented in
 * `CLAUDE.md` §9: when a dev server forces requests to be handled one at a time, a
 * concurrency run's `durationMs` grows roughly linearly with `threadIndex` (each thread
 * effectively waits for every thread dispatched before it), even though every thread's
 * `firedAtMs` proves the client dispatched them all within the same tick. A genuinely
 * concurrent backend shows no such trend — durations cluster regardless of dispatch order.
 *
 * Not proof of serialization (a real backend could coincidentally slow down over a run
 * for unrelated reasons) — a disclosure signal, not a gate; callers must not block or
 * fail a run based on this.
 */
export function detectLikelySerializedExecution(threads: ScenarioThreadResult[]): boolean {
  const settled = threads.filter((t) => t.durationMs !== null)
  if (settled.length < MIN_SAMPLE_SIZE) return false

  const xs = settled.map((t) => t.threadIndex)
  const ys = settled.map((t) => t.durationMs as number)
  return pearsonCorrelation(xs, ys) > 0.6
}
