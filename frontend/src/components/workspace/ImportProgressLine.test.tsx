import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { playEffect } from '@/lib/sakuga'
import { ImportProgressLine } from './ImportProgressLine'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

describe('ImportProgressLine', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it('renders the line and plays import-row once on its own span', () => {
    render(<ImportProgressLine line="Created project" />)

    const span = screen.getByText('Created project')
    expect(span).toHaveClass('leading-relaxed')
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(playEffect).toHaveBeenCalledWith(span, 'import-row')
  })

  it('does not replay on a re-render with the same line', () => {
    const { rerender } = render(<ImportProgressLine line="Created project" />)
    rerender(<ImportProgressLine line="Created project" />)

    expect(playEffect).toHaveBeenCalledTimes(1)
  })

  it('plays once for each of two mounted lines', () => {
    render(
      <>
        <ImportProgressLine line="Created project" />
        <ImportProgressLine line="Created endpoint" />
      </>,
    )

    expect(playEffect).toHaveBeenCalledTimes(2)
  })
})