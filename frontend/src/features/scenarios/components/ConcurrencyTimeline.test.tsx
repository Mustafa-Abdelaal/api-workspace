import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ConcurrencyTimeline } from './ConcurrencyTimeline'
import type { ScenarioThreadResult } from '@/types/scenario'
import type { ThreadTone } from '@/lib/threadTone'

function thread(overrides: Partial<ScenarioThreadResult>): ScenarioThreadResult {
  return {
    threadIndex: 0,
    status: 'success',
    responseStatus: null,
    durationMs: null,
    responseBody: null,
    firedAtMs: null,
    ...overrides,
  }
}

describe('ConcurrencyTimeline — one Tab stop for the whole timeline', () => {
  const threads = [0, 1, 2].map((i) => thread({ threadIndex: i, firedAtMs: i, durationMs: 5, responseStatus: 201 }))
  const tabbable = (container: HTMLElement) => container.querySelectorAll('[data-testid^="concurrency-bar-"][tabindex="0"]')

  it('is a named group with exactly one tabbable thread', () => {
    const { container } = render(<ConcurrencyTimeline threads={threads} />)
    expect(screen.getByRole('group', { name: /thread timeline, 3 threads/i })).toBeInTheDocument()
    expect(tabbable(container)).toHaveLength(1)
    expect(tabbable(container)[0]).toBe(screen.getByTestId('concurrency-bar-0'))
  })

  it('moves the tab stop and the focus with the arrow keys, Home and End', () => {
    const { container } = render(<ConcurrencyTimeline threads={threads} />)
    const bar = (i: number) => screen.getByTestId(`concurrency-bar-${i}`)
    act(() => bar(0).focus())
    fireEvent.keyDown(bar(0), { key: 'ArrowDown' })
    expect(document.activeElement).toBe(bar(1))
    expect(tabbable(container)).toHaveLength(1)
    expect(bar(1)).toHaveAttribute('tabindex', '0')
    expect(bar(0)).toHaveAttribute('tabindex', '-1')
    fireEvent.keyDown(bar(1), { key: 'End' })
    expect(document.activeElement).toBe(bar(2))
    fireEvent.keyDown(bar(2), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(bar(1))
    fireEvent.keyDown(bar(1), { key: 'Home' })
    expect(document.activeElement).toBe(bar(0))
  })
})

describe('ConcurrencyTimeline', () => {
  it('renders nothing when no thread has fired yet', () => {
    const { container } = render(
      <ConcurrencyTimeline
        threads={[thread({ threadIndex: 0 }), thread({ threadIndex: 1 })]}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('positions each bar relative to the earliest firedAtMs in the step', () => {
    const { container } = render(
      <ConcurrencyTimeline
        threads={[
          thread({ threadIndex: 0, firedAtMs: 100.0, durationMs: 20, responseStatus: 201 }),
          thread({ threadIndex: 1, firedAtMs: 102.5, durationMs: 18, responseStatus: 201 }),
        ]}
      />,
    )
    const bars = container.querySelectorAll('[data-testid^="concurrency-bar-"]')
    expect(bars).toHaveLength(2)
    // The step spans 20.5ms (2.5 + 18), so the second bar starts 2.5 / 20.5 of the way in.
    expect(parseFloat((bars[0] as HTMLElement).style.left)).toBe(0)
    expect(parseFloat((bars[1] as HTMLElement).style.left)).toBeCloseTo(12.195, 2)
  })

  it('shows only the duration: the start offset is the app\'s own hand-off, not when the request reached the network', () => {
    render(
      <ConcurrencyTimeline
        threads={[
          thread({ threadIndex: 0, firedAtMs: 100.0, durationMs: 20, responseStatus: 201 }),
          thread({ threadIndex: 1, firedAtMs: 102.5, durationMs: 18, responseStatus: 201 }),
        ]}
      />,
    )
    expect(screen.getByText('18ms')).toBeInTheDocument()
    expect(screen.queryByText(/\+/)).not.toBeInTheDocument()
    expect(screen.getByTestId('concurrency-bar-1').getAttribute('title')).toMatch(/^Thread 2: 18ms, status 201 · started /)
    expect(screen.getByTestId('concurrency-bar-1').getAttribute('title')).not.toMatch(/fired|\+/)
  })

  it('colors a bar of a step without rules like its dot: 2xx green, any other answer red', () => {
    const { container } = render(
      <ConcurrencyTimeline
        threads={[
          thread({ threadIndex: 0, firedAtMs: 0, durationMs: 5, responseStatus: 201 }),
          thread({ threadIndex: 1, firedAtMs: 0, durationMs: 5, responseStatus: 422 }),
          thread({ threadIndex: 2, firedAtMs: 0, durationMs: 5, responseStatus: 500 }),
        ]}
      />,
    )
    const bars = container.querySelectorAll('[data-testid^="concurrency-bar-"]')
    expect(bars[0].className).toContain('bg-green-500')
    expect(bars[1].className).toContain('bg-red-500')
    expect(bars[1].className).not.toContain('bg-yellow-500')
    expect(bars[2].className).toContain('bg-red-500')
  })

  it('overrides status colours with tones when provided', () => {
    const { container } = render(
      <ConcurrencyTimeline
        threads={[
          thread({ threadIndex: 0, firedAtMs: 0, durationMs: 5, responseStatus: 409 }),
          thread({ threadIndex: 1, firedAtMs: 0, durationMs: 5, responseStatus: 201 }),
          thread({ threadIndex: 2, firedAtMs: 0, durationMs: 5, responseStatus: 201 }),
        ]}
        tones={{ 0: 'ok', 1: 'warn', 2: 'bad' } as Record<number, ThreadTone>}
      />,
    )
    const bars = container.querySelectorAll('[data-testid^="concurrency-bar-"]')
    expect(bars[0].className).toContain('bg-green-500')
    expect(bars[1].className).toContain('bg-orange-500')
    expect(bars[2].className).toContain('bg-red-500')
  })

  it('renders an unfired-but-present thread row without a bar (boundary: mixed fired/unfired)', () => {
    const { container } = render(
      <ConcurrencyTimeline
        threads={[
          thread({ threadIndex: 0, firedAtMs: 0, durationMs: 5, responseStatus: 201 }),
          thread({ threadIndex: 1 }),
        ]}
      />,
    )
    const bars = container.querySelectorAll('[data-testid^="concurrency-bar-"]')
    expect(bars).toHaveLength(1)
  })

  it('renders a single fired thread as a zero-offset boundary case', () => {
    const { container } = render(
      <ConcurrencyTimeline threads={[thread({ threadIndex: 0, firedAtMs: 50, durationMs: 3, responseStatus: 201 })]} />,
    )
    const bars = container.querySelectorAll('[data-testid^="concurrency-bar-"]')
    expect(bars).toHaveLength(1)
    expect(parseFloat((bars[0] as HTMLElement).style.left)).toBe(0)
  })

  it('makes each bar keyboard-focusable with an aria-label carrying the same detail as the title', () => {
    const { container } = render(
      <ConcurrencyTimeline
        threads={[thread({ threadIndex: 0, firedAtMs: 0, durationMs: 5, responseStatus: 201 })]}
      />,
    )
    const bar = container.querySelector('[data-testid="concurrency-bar-0"]')
    expect(bar).toHaveAttribute('tabIndex', '0')
    expect(bar?.getAttribute('aria-label')).toBe(bar?.getAttribute('title'))
  })

  describe('wall-clock timestamps (P2-12)', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('includes absolute started and responded-at wall-clock times in the tooltip', () => {
      vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(1700000000000)
      const { container } = render(
        <ConcurrencyTimeline
          threads={[thread({ threadIndex: 0, firedAtMs: 100, durationMs: 20, responseStatus: 201 })]}
        />,
      )
      const title = container.querySelector('[data-testid="concurrency-bar-0"]')?.getAttribute('title') ?? ''
      expect(title).toMatch(/started \d{2}:\d{2}:\d{2}\.\d{3}, responded at \d{2}:\d{2}:\d{2}\.\d{3}/)
    })

    it('derives responded-at from the start time plus durationMs, distinct when duration is non-zero', () => {
      vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(0)
      const { container } = render(
        <ConcurrencyTimeline
          threads={[thread({ threadIndex: 0, firedAtMs: 0, durationMs: 1500, responseStatus: 201 })]}
        />,
      )
      const title = container.querySelector('[data-testid="concurrency-bar-0"]')?.getAttribute('title') ?? ''
      const match = title.match(/started (\d{2}:\d{2}:\d{2}\.\d{3}), responded at (\d{2}:\d{2}:\d{2}\.\d{3})/)
      expect(match).not.toBeNull()
      expect(match![1]).not.toBe(match![2])
    })

    it('uses firedAtEpochMs verbatim and ignores performance.timeOrigin when the anchor is present (regression: fabricated cross-session timestamps)', () => {
      // Simulate the exact bug: a run persisted in an earlier session (firedAtEpochMs anchored
      // to that session's real wall clock) is reopened in a NEW session whose timeOrigin is
      // wildly different. The old computation (`performance.timeOrigin + firedAtMs`) would
      // silently blend the two and render a plausible but wrong time; the fix must not.
      vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(9_999_999_999_999)
      const knownEpochMs = Date.UTC(2026, 0, 1, 12, 0, 0, 0)
      const { container } = render(
        <ConcurrencyTimeline
          threads={[
            thread({
              threadIndex: 0,
              firedAtMs: 500, // a stale, unrelated performance.now() value from the original session
              firedAtEpochMs: knownEpochMs,
              durationMs: 0,
              responseStatus: 201,
            }),
          ]}
        />,
      )
      const title = container.querySelector('[data-testid="concurrency-bar-0"]')?.getAttribute('title') ?? ''
      const expected = new Date(knownEpochMs)
      const pad = (n: number, len = 2) => String(n).padStart(len, '0')
      const expectedStr = `${pad(expected.getHours())}:${pad(expected.getMinutes())}:${pad(expected.getSeconds())}.${pad(expected.getMilliseconds(), 3)}`
      expect(title).toContain(`started ${expectedStr}`)
    })

    it('falls back to the legacy timeOrigin computation when firedAtEpochMs is absent (runs persisted before this field existed)', () => {
      vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(1700000000000)
      const { container } = render(
        <ConcurrencyTimeline
          threads={[thread({ threadIndex: 0, firedAtMs: 100, durationMs: 20, responseStatus: 201 })]}
        />,
      )
      const title = container.querySelector('[data-testid="concurrency-bar-0"]')?.getAttribute('title') ?? ''
      const expected = new Date(1700000000000 + 100)
      const pad = (n: number, len = 2) => String(n).padStart(len, '0')
      const expectedStr = `${pad(expected.getHours())}:${pad(expected.getMinutes())}:${pad(expected.getSeconds())}.${pad(expected.getMilliseconds(), 3)}`
      expect(title).toContain(`started ${expectedStr}`)
    })
  })
})
