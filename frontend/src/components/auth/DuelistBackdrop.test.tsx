import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { DuelistBackdrop } from './DuelistBackdrop'

describe('DuelistBackdrop', () => {
  it('renders without crashing when canvas 2D context is unavailable (jsdom)', () => {
    const { getByTestId } = render(<DuelistBackdrop />)
    expect(getByTestId('duelist-backdrop')).toBeInTheDocument()
  })

  it('renders the deep starfield with the specified star count', () => {
    const { getByTestId } = render(<DuelistBackdrop />)
    const starfield = getByTestId('duelist-starfield')
    expect(starfield.children).toHaveLength(190)
  })

  it('renders exactly one canvas for the warp tunnel/comets', () => {
    const { container } = render(<DuelistBackdrop />)
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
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
