import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { WandererBackdrop } from './WandererBackdrop'
import { clearClockOverride, setClockOverride } from '@/lib/postboyClock'

describe('WandererBackdrop', () => {
  const originalAnimate = Element.prototype.animate

  afterEach(() => {
    Element.prototype.animate = originalAnimate
    clearClockOverride()
    vi.unstubAllGlobals()
  })

  it('with the system set to reduce motion: no rider or dust devil, and nothing loops', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { container } = render(<WandererBackdrop />)
    expect(container.querySelector('[data-scenery="rider"]')).toBeNull()
    expect(container.querySelector('[data-scenery="dust-devil"]')).toBeNull()
    expect(container.querySelector('[class*="animate-"]')).toBeNull()
    expect(container.querySelector('[data-scenery="windmill"]')).not.toBeNull()
  })

  it('renders without crashing when canvas 2D context is unavailable (jsdom)', () => {
    setClockOverride(12)
    const { getByTestId } = render(<WandererBackdrop />)
    expect(getByTestId('wanderer-backdrop')).toBeInTheDocument()
  })

  it('renders two canvases: sky gradient and sandstorm', () => {
    const { container } = render(<WandererBackdrop />)
    expect(container.querySelectorAll('canvas')).toHaveLength(2)
  })

  it('renders the parallax layers back to front, each dune with its own scenery in front of it', () => {
    const { getByTestId } = render(<WandererBackdrop />)
    const layers = ['sky', 'far', 'mid', 'near'].map((name) => getByTestId(`wanderer-layer-${name}`))
    for (let i = 1; i < layers.length; i++) {
      expect(layers[i - 1].compareDocumentPosition(layers[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(layers[0].querySelector('[data-scenery="vultures"]')).not.toBeNull()
    expect(layers[1].querySelector('[data-scenery="windmill"]')).not.toBeNull()
    expect(layers[2].querySelector('[data-scenery="telegraph"]')).not.toBeNull()
    expect(layers[3].querySelector('[data-scenery="signpost"]')).not.toBeNull()
  })

  it('flowers the cacti at noon and lights the campfire at midnight', () => {
    setClockOverride(12)
    const { container, unmount } = render(<WandererBackdrop />)
    expect(container.querySelector('[data-scenery="saguaro-flower"]')).not.toBeNull()
    expect(container.querySelector('[data-scenery="campfire-glow"]')).toBeNull()
    unmount()
    setClockOverride(0)
    const night = render(<WandererBackdrop />)
    expect(night.container.querySelector('[data-scenery="saguaro-flower"]')).toBeNull()
    expect(night.container.querySelector('[data-scenery="campfire-glow"]')).not.toBeNull()
  })

  it('rolls a tumbleweed across the dunes for each postboyTumbleweed() call', () => {
    vi.stubGlobal('Audio', class { currentTime = 0; play = () => Promise.resolve(); pause() {} addEventListener() {} })
    // jsdom has no Web Animations API; without it a tumbleweed leaves at once. Restored in afterEach.
    Element.prototype.animate = vi.fn(() => ({ cancel: vi.fn(), onfinish: null })) as unknown as typeof originalAnimate
    const { container } = render(<WandererBackdrop />)
    act(() => {
      for (let i = 0; i < 30; i++) window.postboyTumbleweed?.()
    })
    const weeds = container.querySelectorAll('[data-scenery="tumbleweed"]')
    expect(weeds).toHaveLength(30)
    for (const weed of weeds) {
      const layer = weed.closest('[data-testid^="wanderer-layer-"]')?.getAttribute('data-testid')
      expect(['wanderer-layer-mid', 'wanderer-layer-near']).toContain(layer)
    }
  })

  it('unmounts cleanly without throwing (rAF cleanup)', () => {
    const { unmount } = render(<WandererBackdrop />)
    expect(() => unmount()).not.toThrow()
  })

  it('is decorative — hidden from assistive tech', () => {
    const { getByTestId } = render(<WandererBackdrop />)
    expect(getByTestId('wanderer-backdrop')).toHaveAttribute('aria-hidden', 'true')
  })
})
