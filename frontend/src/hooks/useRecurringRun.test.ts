import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRecurringRun } from './useRecurringRun'

const TIMING = { first: 1000, minGap: 5000, maxGap: 5000 }

function fakeAnimation() {
  return { onfinish: null as (() => void) | null, cancel: vi.fn() } as unknown as Animation
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
}

describe('useRecurringRun', () => {
  let el: HTMLDivElement
  let runs: Animation[]
  let run: (el: HTMLDivElement) => Animation

  beforeEach(() => {
    vi.useFakeTimers()
    el = document.createElement('div')
    el.animate = vi.fn() as unknown as typeof el.animate
    runs = []
    run = vi.fn(() => {
      const animation = fakeAnimation()
      runs.push(animation)
      return animation
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    setHidden(false)
  })

  it('runs after the first delay, then again a gap after each run finishes', () => {
    renderHook(() => useRecurringRun({ current: el }, run, TIMING, true))
    vi.advanceTimersByTime(999)
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(20000) // the run is still going: nothing new starts
    expect(run).toHaveBeenCalledTimes(1)
    runs[0].onfinish?.call(runs[0], new Event('finish') as AnimationPlaybackEvent)
    vi.advanceTimersByTime(5000)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('skips a run that falls due while the tab is hidden', () => {
    renderHook(() => useRecurringRun({ current: el }, run, TIMING, true))
    setHidden(true)
    vi.advanceTimersByTime(1000)
    expect(run).not.toHaveBeenCalled()
    setHidden(false)
    vi.advanceTimersByTime(5000)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('does nothing when disabled (reduced motion)', () => {
    renderHook(() => useRecurringRun({ current: el }, run, TIMING, false))
    vi.advanceTimersByTime(60000)
    expect(run).not.toHaveBeenCalled()
  })

  it('does nothing without the Web Animations API', () => {
    const bare = document.createElement('div')
    Object.defineProperty(bare, 'animate', { value: undefined })
    renderHook(() => useRecurringRun({ current: bare }, run, TIMING, true))
    vi.advanceTimersByTime(60000)
    expect(run).not.toHaveBeenCalled()
  })

  it('cancels the running pass and the next one on unmount', () => {
    const { unmount } = renderHook(() => useRecurringRun({ current: el }, run, TIMING, true))
    vi.advanceTimersByTime(1000)
    unmount()
    expect(runs[0].cancel).toHaveBeenCalled()
    runs[0].onfinish?.call(runs[0], new Event('finish') as AnimationPlaybackEvent)
    vi.advanceTimersByTime(60000)
    expect(run).toHaveBeenCalledTimes(1)
  })
})
