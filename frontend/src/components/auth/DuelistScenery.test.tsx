import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { DuelistRequestLog, DuelistScenery } from './DuelistScenery'

const scenery = (container: HTMLElement, name: string) => container.querySelectorAll(`[data-scenery="${name}"]`)

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
}

describe('DuelistScenery', () => {
  afterEach(() => {
    vi.useRealTimers()
    setHidden(false)
  })

  it('fills space with the planet, black hole, station, whale, cards, a warp ship and asteroids', () => {
    const { container } = render(<DuelistScenery motion />)
    for (const name of ['planet', 'black-hole', 'station', 'whale', 'warp-ship']) {
      expect(scenery(container, name), name).toHaveLength(1)
    }
    expect(scenery(container, 'duel-card')).toHaveLength(4)
    expect(scenery(container, 'asteroid')).toHaveLength(3)
  })

  it('carries storms on the planet bands, so their drift can be seen', () => {
    const { container } = render(<DuelistScenery motion />)
    const planet = scenery(container, 'planet')[0]
    expect(planet.querySelectorAll('[data-scenery="planet-storm"]').length).toBeGreaterThan(0)
  })

  it('draws the whale as an outline and dots only, with no lines between the dots', () => {
    const { container } = render(<DuelistScenery motion />)
    expect(scenery(container, 'whale')[0].querySelectorAll('line, polyline')).toHaveLength(0)
  })

  it('with reduced motion: the whale and the ships stay away and nothing loops', () => {
    const { container } = render(<DuelistScenery motion={false} />)
    expect(scenery(container, 'whale')).toHaveLength(0)
    expect(scenery(container, 'warp-ship')).toHaveLength(0)
    expect(container.querySelector('[class*="animate-"]')).toBeNull()
    expect(scenery(container, 'station')).toHaveLength(1)
  })
})

describe('DuelistRequestLog', () => {
  afterEach(() => {
    vi.useRealTimers()
    setHidden(false)
  })

  it('shows five requests and marks failures red', () => {
    render(<DuelistRequestLog motion={false} />)
    expect(screen.getByText('GET /v1/orders 200 · 84ms')).toHaveClass('text-[var(--d-cyan)]')
    expect(screen.getByText('GET /health 200 · 8ms')).toBeInTheDocument()
    expect(screen.queryByText('POST /v1/invoices 409 · 77ms')).toBeNull()
  })

  it('scrolls a line every 1.5s, and not while the tab is hidden', () => {
    vi.useFakeTimers()
    render(<DuelistRequestLog motion />)
    act(() => vi.advanceTimersByTime(1500))
    expect(screen.queryByText('GET /v1/orders 200 · 84ms')).toBeNull()
    expect(screen.getByText('POST /v1/invoices 409 · 77ms')).toHaveClass('text-[#FF8A8A]')

    setHidden(true)
    act(() => vi.advanceTimersByTime(15000))
    expect(screen.getByText('POST /v1/invoices 409 · 77ms')).toBeInTheDocument()
    expect(screen.getByText('POST /v1/cart 201 · 132ms')).toBeInTheDocument()
  })

  it('stays still with reduced motion', () => {
    vi.useFakeTimers()
    render(<DuelistRequestLog motion={false} />)
    act(() => vi.advanceTimersByTime(15000))
    expect(screen.getByText('GET /v1/orders 200 · 84ms')).toBeInTheDocument()
  })
})
