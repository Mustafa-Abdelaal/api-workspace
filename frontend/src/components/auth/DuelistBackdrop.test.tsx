import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { DuelistBackdrop } from './DuelistBackdrop'
// Installs window.postboyTumbleweed, as the sign-in page's desert backdrop does in the app.
import '@/lib/tumbleweeds'

describe('DuelistBackdrop', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('with the system set to reduce motion: no whale or ships, and the scenery stands still', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { container, getByTestId } = render(<DuelistBackdrop />)
    expect(container.querySelector('[data-scenery="whale"]')).toBeNull()
    expect(container.querySelector('[data-scenery="warp-ship"]')).toBeNull()
    expect(getByTestId('duelist-layer-scenery').querySelector('[class*="animate-"]')).toBeNull()
  })

  it('renders without crashing when canvas 2D context is unavailable (jsdom)', () => {
    const { getByTestId } = render(<DuelistBackdrop />)
    expect(getByTestId('duelist-backdrop')).toBeInTheDocument()
  })

  it('leaves the hidden deep field out while the warp canvas runs', () => {
    const { queryByTestId } = render(<DuelistBackdrop />)
    expect(queryByTestId('duelist-starfield')).toBeNull()
  })

  it('renders the deep starfield with the specified star count for the reduced-motion still', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { getByTestId } = render(<DuelistBackdrop />)
    const starfield = getByTestId('duelist-starfield')
    expect(starfield.children).toHaveLength(190)
  })

  it('renders exactly one canvas for the warp tunnel/comets', () => {
    const { container } = render(<DuelistBackdrop />)
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
  })

  it('puts the scenery above the warp canvas, whose trail fill would cover it', () => {
    const { container, getByTestId } = render(<DuelistBackdrop />)
    const canvas = container.querySelector('canvas')!
    const scenery = getByTestId('duelist-layer-scenery')
    expect(canvas.compareDocumentPosition(scenery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(scenery.querySelector('[data-scenery="planet"]')).not.toBeNull()
    expect(container.querySelector('[data-scenery="request-log"]')).not.toBeNull()
  })

  it('answers postboyTumbleweed() with a quiet note: tumbleweeds are a desert thing', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const { container } = render(<DuelistBackdrop />)
    window.postboyTumbleweed?.()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('tumbleweeds live in the desert'))
    expect(container.querySelector('[data-scenery="tumbleweed"]')).toBeNull()
    info.mockRestore()
  })

  it('unmounts cleanly without throwing (rAF/timeout cleanup)', () => {
    const { unmount } = render(<DuelistBackdrop />)
    expect(() => unmount()).not.toThrow()
  })

  it('is decorative — hidden from assistive tech', () => {
    const { getByTestId } = render(<DuelistBackdrop />)
    expect(getByTestId('duelist-backdrop')).toHaveAttribute('aria-hidden', 'true')
  })
})
