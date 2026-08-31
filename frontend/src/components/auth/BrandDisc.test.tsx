import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrandDisc } from './BrandDisc'
import { clearClockOverride, setClockOverride } from '@/lib/postboyClock'

describe('BrandDisc', () => {
  afterEach(() => {
    clearClockOverride()
    vi.useRealTimers()
  })

  it('renders as an accessible toggle button', () => {
    render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Toggle theme' })).toBeInTheDocument()
  })

  it('calls onToggleTheme when clicked', async () => {
    const user = userEvent.setup()
    const onToggleTheme = vi.fn()
    render(<BrandDisc theme="dark" onToggleTheme={onToggleTheme} />)
    await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(onToggleTheme).toHaveBeenCalledTimes(1)
  })

  it('renders the fixed sci-fi portal face in Duelist (dark) — never lunar (ADR-023 §5)', () => {
    setClockOverride(0) // midnight, would be "moon" territory if this were Wanderer
    render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} />)
    expect(screen.getByTestId('disc-face-portal')).toBeInTheDocument()
    expect(screen.queryByTestId('disc-face-moon')).not.toBeInTheDocument()
  })

  it('renders the sun face in Wanderer (light) during daytime hours', () => {
    setClockOverride(12)
    render(<BrandDisc theme="light" onToggleTheme={vi.fn()} />)
    expect(screen.getByTestId('disc-face-sun')).toBeInTheDocument()
  })

  it('renders the lunar moon face in Wanderer (light) at night', () => {
    setClockOverride(0)
    render(<BrandDisc theme="light" onToggleTheme={vi.fn()} />)
    expect(screen.getByTestId('disc-face-moon')).toBeInTheDocument()
  })

  it("positions the disc along the Wanderer arc via the debug clock override, independent of the real clock", () => {
    setClockOverride(12) // solar noon — apex of the arc
    render(<BrandDisc theme="light" onToggleTheme={vi.fn()} />)
    const disc = screen.getByRole('button', { name: 'Toggle theme' })
    expect(disc).toHaveStyle({ left: '50%', top: `${((46 + 34) / 780) * 100}%` })
  })

  it('does not move — stays fixed top-center — in Duelist regardless of clock override', () => {
    setClockOverride(12)
    render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} />)
    const disc = screen.getByRole('button', { name: 'Toggle theme' })
    expect(disc).not.toHaveAttribute('style')
    expect(disc.className).toContain('left-1/2')
  })
})
