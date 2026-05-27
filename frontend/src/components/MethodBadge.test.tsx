import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MethodBadge } from './MethodBadge'

describe('MethodBadge', () => {
  it('renders GET with blue color class', () => {
    const { container } = render(<MethodBadge method="GET" />)
    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('text-blue-400')
  })

  it('renders POST with green color class', () => {
    const { container } = render(<MethodBadge method="POST" />)
    expect(screen.getByText('POST')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('text-green-400')
  })

  it('renders PUT with yellow color class', () => {
    const { container } = render(<MethodBadge method="PUT" />)
    expect(screen.getByText('PUT')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('text-yellow-400')
  })

  it('renders PATCH with orange color class', () => {
    const { container } = render(<MethodBadge method="PATCH" />)
    expect(screen.getByText('PATCH')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('text-orange-400')
  })

  it('renders DELETE with red color class', () => {
    const { container } = render(<MethodBadge method="DELETE" />)
    expect(screen.getByText('DELETE')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('text-red-400')
  })

  it('applies additional className prop', () => {
    const { container } = render(<MethodBadge method="GET" className="my-custom-class" />)
    expect(container.firstChild).toHaveClass('my-custom-class')
  })
})
