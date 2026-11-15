import { useEffect, type RefObject } from 'react'

export interface RecurringRunTiming {
  /** Delay before the first run, in ms. */
  first: number
  /** The pause between one run's end and the next run, drawn between these two, in ms. */
  minGap: number
  maxGap: number
}

/**
 * Plays `run` on the element now and then (LOGIN-STAGE-MOTION slice d: the rider, the dust
 * devil, the space whale, the warp ships). `run` starts one Web Animations API pass and returns
 * it; when it finishes, the next pass waits a random gap. A pass that falls due while the tab
 * is hidden is skipped, not queued. Nothing runs when `enabled` is false (reduced motion) or the
 * browser has no Web Animations API, and unmounting cancels the timer and the running pass.
 */
export function useRecurringRun<T extends Element>(
  ref: RefObject<T | null>,
  run: (el: T) => Animation,
  timing: RecurringRunTiming,
  enabled: boolean,
): void {
  const { first, minGap, maxGap } = timing

  useEffect(() => {
    if (!enabled) return
    let timer: number | undefined
    let animation: Animation | undefined
    let stopped = false

    const schedule = (delay: number) => {
      timer = window.setTimeout(go, delay)
    }
    const gap = () => minGap + Math.random() * (maxGap - minGap)

    function go() {
      const el = ref.current
      if (stopped || !el || typeof el.animate !== 'function') return
      if (document.hidden) {
        schedule(gap())
        return
      }
      animation = run(el)
      animation.onfinish = () => {
        if (!stopped) schedule(gap())
      }
    }

    schedule(first)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      animation?.cancel()
    }
  }, [ref, run, first, minGap, maxGap, enabled])
}
