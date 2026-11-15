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

  describe('holding the portal (the Sharingan trigger)', () => {
    it('calls onHold after about 1.3s, fills a red ring meanwhile, and the release does not switch the theme', () => {
      vi.useFakeTimers()
      const onHold = vi.fn()
      const onToggleTheme = vi.fn()
      render(<BrandDisc theme="dark" onToggleTheme={onToggleTheme} onHold={onHold} />)
      const disc = screen.getByTestId('brand-disc')
      fireEvent.pointerDown(disc)
      expect(screen.getByTestId('disc-hold-ring')).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(1299)
      })
      expect(onHold).not.toHaveBeenCalled()
      act(() => {
        vi.advanceTimersByTime(2)
      })
      expect(onHold).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('disc-hold-ring')).not.toBeInTheDocument()
      fireEvent.pointerUp(disc)
      fireEvent.click(disc)
      expect(onToggleTheme).not.toHaveBeenCalled()
      // The next short click switches the theme again.
      fireEvent.pointerDown(disc)
      fireEvent.pointerUp(disc)
      fireEvent.click(disc)
      expect(onToggleTheme).toHaveBeenCalledTimes(1)
    })

    it('a hold released off the disc does not swallow the next keyboard click', () => {
      vi.useFakeTimers()
      const onToggleTheme = vi.fn()
      render(<BrandDisc theme="dark" onToggleTheme={onToggleTheme} onHold={vi.fn()} />)
      const disc = screen.getByTestId('brand-disc')
      fireEvent.pointerDown(disc)
      act(() => {
        vi.advanceTimersByTime(1400)
      })
      fireEvent.pointerLeave(disc)
      fireEvent.click(disc)
      expect(onToggleTheme).toHaveBeenCalledTimes(1)
    })

    it('letting go early does nothing, and a short click still switches the theme', () => {
      vi.useFakeTimers()
      const onHold = vi.fn()
      const onToggleTheme = vi.fn()
      render(<BrandDisc theme="dark" onToggleTheme={onToggleTheme} onHold={onHold} />)
      const disc = screen.getByTestId('brand-disc')
      fireEvent.pointerDown(disc)
      act(() => {
        vi.advanceTimersByTime(600)
      })
      fireEvent.pointerUp(disc)
      fireEvent.click(disc)
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(onHold).not.toHaveBeenCalled()
      expect(onToggleTheme).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('disc-hold-ring')).not.toBeInTheDocument()
    })

    it('does nothing without onHold (Wanderer)', () => {
      vi.useFakeTimers()
      render(<BrandDisc theme="light" onToggleTheme={vi.fn()} />)
      fireEvent.pointerDown(screen.getByTestId('brand-disc'))
      expect(screen.queryByTestId('disc-hold-ring')).not.toBeInTheDocument()
    })

    it('stops the timer on unmount', () => {
      vi.useFakeTimers()
      const onHold = vi.fn()
      const { unmount } = render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} onHold={onHold} />)
      fireEvent.pointerDown(screen.getByTestId('brand-disc'))
      unmount()
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(onHold).not.toHaveBeenCalled()
    })

    it('the portal face grows away while the eye is on', () => {
      render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} eyeOn />)
      expect(screen.getByTestId('disc-face').className).toContain('scale-[.2]')
    })

    it('the dashed ring around the portal fades away with it while the eye is on', () => {
      const { rerender } = render(<BrandDisc theme="dark" onToggleTheme={vi.fn()} />)
      expect(screen.getByTestId('disc-ring').className).not.toContain('opacity-0')
      rerender(<BrandDisc theme="dark" onToggleTheme={vi.fn()} eyeOn />)
      expect(screen.getByTestId('disc-ring').className).toContain('opacity-0')
    })
  })
})
