import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { BoltDartIcon } from './BoltDartIcon'

describe('BoltDartIcon', () => {
  it('renders a single polygon glyph with no visible text', () => {
    const { container } = render(<BoltDartIcon />)
    const svg = container.querySelector('svg')
    expect(svg).toBeInTheDocument()
    expect(container.querySelectorAll('polygon')).toHaveLength(1)
    expect(container.textContent).toBe('')
  })

  it('is hidden from assistive tech (decorative mark, not a labeled control)', () => {
    const { container } = render(<BoltDartIcon />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('merges a custom className onto the svg', () => {
    const { container } = render(<BoltDartIcon className="h-4 w-4 text-red-500" />)
    expect(container.querySelector('svg')).toHaveClass('h-4', 'w-4', 'text-red-500')
  })
})
