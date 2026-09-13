import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { VerifiedBadge } from './VerifiedBadge'

describe('VerifiedBadge', () => {
  it('renders with the default title', () => {
    render(<VerifiedBadge />)
    expect(screen.getByTitle('Verified project')).toBeInTheDocument()
  })

  it('renders with a custom title', () => {
    render(<VerifiedBadge title="Canonical project" />)
    expect(screen.getByTitle('Canonical project')).toBeInTheDocument()
    expect(screen.queryByTitle('Verified project')).not.toBeInTheDocument()
  })

  it('includes screen-reader-only text matching the title', () => {
    render(<VerifiedBadge title="Canonical project" />)
    expect(screen.getByText('Canonical project')).toHaveClass('sr-only')
  })
})
