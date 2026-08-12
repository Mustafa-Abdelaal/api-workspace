import { describe, it, expect, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import { ConcurrencyTimeline } from './ConcurrencyTimeline'
import type { ScenarioThreadResult } from '@/types/scenario'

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
    expect(bars[0].getAttribute('title')).toContain('fired +0.00ms')
    expect(bars[1].getAttribute('title')).toContain('fired +2.50ms')
  })

  it('colors bars by response status class (2xx/4xx/5xx)', () => {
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
    expect(bars[1].className).toContain('bg-yellow-500')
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
    expect(bars[0].getAttribute('title')).toContain('fired +0.00ms')
  })

  describe('wall-clock timestamps (P2-12)', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('includes absolute fired-at and responded-at wall-clock times in the tooltip', () => {
      vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(1700000000000)
      const { container } = render(
        <ConcurrencyTimeline
          threads={[thread({ threadIndex: 0, firedAtMs: 100, durationMs: 20, responseStatus: 201 })]}
        />,
      )
      const title = container.querySelector('[data-testid="concurrency-bar-0"]')?.getAttribute('title') ?? ''
      expect(title).toMatch(/fired at \d{2}:\d{2}:\d{2}\.\d{3}, responded at \d{2}:\d{2}:\d{2}\.\d{3}/)
    })

    it('derives responded-at from fired-at plus durationMs, distinct when duration is non-zero', () => {
      vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(0)
      const { container } = render(
        <ConcurrencyTimeline
          threads={[thread({ threadIndex: 0, firedAtMs: 0, durationMs: 1500, responseStatus: 201 })]}
        />,
      )
      const title = container.querySelector('[data-testid="concurrency-bar-0"]')?.getAttribute('title') ?? ''
      const match = title.match(/fired at (\d{2}:\d{2}:\d{2}\.\d{3}), responded at (\d{2}:\d{2}:\d{2}\.\d{3})/)
      expect(match).not.toBeNull()
      expect(match![1]).not.toBe(match![2])
    })
  })
})
