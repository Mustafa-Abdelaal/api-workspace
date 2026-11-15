import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrandDisc } from './BrandDisc'
import { clearClockOverride, setClockOverride } from '@/lib/postboyClock'


/**
 * jsdom has no AnimationEvent, so `fireEvent.animationEnd` drops `animationName` (set by hand here),
 * and React then listens for the prefixed `webkitAnimationEnd` name, so both are fired.
 */
function endAnimation(el: Element, animationName: string) {
  for (const type of ['animationend', 'webkitAnimationEnd']) {
    fireEvent(el, Object.assign(new Event(type, { bubbles: true }), { animationName }))
  }
}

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

  it('pulses the face by scale only while signing in, never the button (whose transform centres it)', () => {
    render(<BrandDisc theme="light" onToggleTheme={vi.fn()} signingIn />)
    expect(screen.getByTestId('disc-face').className).toContain('animate-[disc-pulse')
    expect(screen.getByTestId('brand-disc').className).not.toContain('disc-pulse')
  })

  it('dims after a failed attempt until the dim ends', () => {
    const { rerender } = render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} failedAttempts={0} />)
    const disc = screen.getByTestId('brand-disc')
    expect(disc.className).not.toContain('disc-dim')
    rerender(<BrandDisc theme="dark" onToggleTheme={vi.fn()} failedAttempts={1} />)
    expect(disc.className).toContain('animate-[disc-dim_1.5s_ease-in-out]')
    act(() => endAnimation(disc, 'disc-dim'))
    expect(disc.className).not.toContain('disc-dim')
    rerender(<BrandDisc theme="dark" onToggleTheme={vi.fn()} failedAttempts={2} />)
    expect(disc.className).toContain('animate-[disc-dim-again_1.5s_ease-in-out]')
  })
})
