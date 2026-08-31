import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { AmbientTexture } from './AmbientTexture'

describe('AmbientTexture', () => {
  it('is decorative — hidden from assistive tech', () => {
    const { container } = render(<AmbientTexture />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  })

  it('is dark-mode only (hidden by default, shown under the dark: variant)', () => {
    const { container } = render(<AmbientTexture />)
    expect(container.firstChild).toHaveClass('hidden', 'dark:block')
  })

  it('never intercepts pointer events', () => {
    const { container } = render(<AmbientTexture />)
    expect(container.firstChild).toHaveClass('pointer-events-none')
  })
})
