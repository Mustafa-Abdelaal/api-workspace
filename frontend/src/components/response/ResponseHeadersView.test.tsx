import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ResponseHeadersView } from './ResponseHeadersView'

describe('ResponseHeadersView', () => {
  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows a message when there are no headers', () => {
    render(<ResponseHeadersView headers={{}} />)
    expect(screen.getByText('No response headers captured.')).toBeInTheDocument()
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders a row for each header with its key and value', () => {
    render(<ResponseHeadersView headers={{ 'Content-Type': 'application/json', 'X-Request-Id': 'abc-123' }} />)
    expect(screen.getByText('Content-Type')).toBeInTheDocument()
    expect(screen.getByText('application/json')).toBeInTheDocument()
    expect(screen.getByText('X-Request-Id')).toBeInTheDocument()
    expect(screen.getByText('abc-123')).toBeInTheDocument()
  })

  it('exposes a copy button for each header value', () => {
    render(<ResponseHeadersView headers={{ 'Content-Type': 'application/json', 'X-Request-Id': 'abc-123' }} />)
    expect(screen.getAllByRole('button', { name: 'Copy header value' })).toHaveLength(2)
  })

  // ── Boundary edge case ─────────────────────────────────────────────────────

  it('sets a title attribute with the full value for long, truncated headers', () => {
    const longValue = 'default-src \'self\'; report-to csp-endpoint; max-age=31536000; includeSubDomains'
    render(<ResponseHeadersView headers={{ 'Report-To': longValue }} />)
    const cell = screen.getByText(longValue).closest('div')
    expect(cell).toHaveAttribute('title', longValue)
  })

  it('keeps every row single-line via truncate instead of wrapping', () => {
    const longValue = 'x'.repeat(300)
    render(<ResponseHeadersView headers={{ 'Report-To': longValue }} />)
    expect(screen.getByText(longValue)).toHaveClass('truncate')
  })
})
