import { afterEach, describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { WandererBackdrop } from './WandererBackdrop'
import { clearClockOverride, setClockOverride } from '@/lib/postboyClock'

describe('WandererBackdrop', () => {
  afterEach(() => {
    clearClockOverride()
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

  it('renders the three-layer parallax dune silhouette plus ruins and birds', () => {
    const { container } = render(<WandererBackdrop />)
    expect(container.querySelectorAll('svg')).toHaveLength(5)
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
