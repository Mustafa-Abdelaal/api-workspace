import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthLayout, type AuthStageHandle } from './AuthLayout'
import { useUIStore, resetUIStore } from '@/lib/store'


/**
 * jsdom has no AnimationEvent, so `fireEvent.animationEnd` drops `animationName` (set by hand here),
 * and React then listens for the prefixed `webkitAnimationEnd` name, so both are fired.
 */
function endAnimation(el: Element, animationName: string) {
  for (const type of ['animationend', 'webkitAnimationEnd']) {
    fireEvent(el, Object.assign(new Event(type, { bubbles: true }), { animationName }))
  }
}

describe('AuthLayout', () => {
  beforeEach(() => {
    resetUIStore()
  })

  afterEach(() => {
    resetUIStore()
    vi.unstubAllGlobals()
    delete (document as { startViewTransition?: unknown }).startViewTransition
    document.documentElement.classList.remove('login-theme-circle')
  })

  it('renders the wrapped children (the login/register form) unchanged', () => {
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByText('form content')).toBeInTheDocument()
  })

  it('renders the Duelist backdrop in dark theme', () => {
    useUIStore.setState({ theme: 'dark' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByTestId('duelist-backdrop')).toBeInTheDocument()
    expect(screen.queryByTestId('wanderer-backdrop')).not.toBeInTheDocument()
  })

  it('renders the Wanderer backdrop in light theme', () => {
    useUIStore.setState({ theme: 'light' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByTestId('wanderer-backdrop')).toBeInTheDocument()
    expect(screen.queryByTestId('duelist-backdrop')).not.toBeInTheDocument()
  })

  it('shows the wordmark "POS BOY" text content around the bolt glyph', () => {
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    // Matched as one element: the Duelist request log also has "POST" lines.
    expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === 'POSBOY')).toBeInTheDocument()
  })

  it('shows the unchanged tagline', () => {
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    expect(screen.getByText('Contract-first API workspace')).toBeInTheDocument()
  })

  it("clicking the disc toggles the theme via the existing useUIStore action (no new state)", async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'dark' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(useUIStore.getState().theme).toBe('light')
  })

  describe('sign-in reactions (ADR-023 §3.7)', () => {
    function reduceMotion() {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    }

    it('rises the card once on load', () => {
      render(<AuthLayout><div>form content</div></AuthLayout>)
      expect(screen.getByTestId('auth-card').parentElement?.className).toContain('animate-[card-rise')
    })

    it('a failed attempt shakes the card, and the rise does not run again', () => {
      const { rerender } = render(<AuthLayout failedAttempts={0}><div>form content</div></AuthLayout>)
      const card = screen.getByTestId('auth-card')
      const riseClasses = card.parentElement?.className
      expect(card.className).not.toContain('card-shake')
      rerender(<AuthLayout failedAttempts={1}><div>form content</div></AuthLayout>)
      expect(card.className).toContain('animate-[card-shake_0.4s_cubic-bezier(0.36,0.07,0.19,0.97)_both]')
      expect(card.className).toContain('will-change-transform')
      expect(card.parentElement?.className).toBe(riseClasses)
    })

    it('a failure during a running shake restarts it under the twin keyframe name', () => {
      const { rerender } = render(<AuthLayout failedAttempts={1}><div>form content</div></AuthLayout>)
      const card = screen.getByTestId('auth-card')
      expect(card.className).toContain('animate-[card-shake_')
      rerender(<AuthLayout failedAttempts={2}><div>form content</div></AuthLayout>)
      expect(card.className).toContain('animate-[card-shake-again_')
      act(() => endAnimation(card, 'card-shake-again'))
      expect(card.className).not.toContain('card-shake')
    })

    it('stops shaking when the shake ends, and shakes again on the next failure', () => {
      const { rerender } = render(<AuthLayout failedAttempts={1}><div>form content</div></AuthLayout>)
      const card = screen.getByTestId('auth-card')
      act(() => endAnimation(card, 'card-shake'))
      expect(card.className).not.toContain('card-shake')
      rerender(<AuthLayout failedAttempts={2}><div>form content</div></AuthLayout>)
      expect(card.className).toContain('card-shake')
    })

    it('dims the disc after a failed attempt and pulses it while signing in', () => {
      render(<AuthLayout signingIn failedAttempts={1}><div>form content</div></AuthLayout>)
      expect(screen.getByTestId('brand-disc').className).toContain('animate-[disc-dim')
      expect(screen.getByTestId('disc-face').className).toContain('animate-[disc-pulse')
    })

    it('with reduced motion: no rise, no shake, no pulse', () => {
      reduceMotion()
      render(<AuthLayout signingIn failedAttempts={1}><div>form content</div></AuthLayout>)
      const card = screen.getByTestId('auth-card')
      expect(card.className).not.toContain('card-shake')
      expect(card.parentElement?.className).not.toContain('card-rise')
      expect(screen.getByTestId('disc-face').className).not.toContain('disc-pulse')
    })

    it('enter() resolves (the light needs the Web Animations API, which jsdom lacks) and stops the pulse first', async () => {
      const stage = createRef<AuthStageHandle>()
      render(<AuthLayout ref={stage} signingIn><div>form content</div></AuthLayout>)
      expect(screen.getByTestId('disc-face').className).toContain('disc-pulse')
      await act(async () => {
        await expect(stage.current?.enter()).resolves.toBeUndefined()
      })
      expect(screen.getByTestId('disc-face').className).not.toContain('disc-pulse')
    })
  })

  describe('theme switch: a circle out of the disc (ADR-023 §3.2)', () => {
    it('swaps at once where View Transitions are unavailable', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ theme: 'light' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
      expect(useUIStore.getState().theme).toBe('dark')
    })

    it('switches inside a view transition and marks <html> only for that transition', async () => {
      let finish: () => void = () => {}
      const startViewTransition = vi.fn((update: () => void) => {
        update()
        return {
          ready: Promise.reject(new Error('skipped')),
          finished: new Promise<void>((resolve) => {
            finish = resolve
          }),
        }
      })
      Object.defineProperty(document, 'startViewTransition', { value: startViewTransition, configurable: true, writable: true })
      useUIStore.setState({ theme: 'dark' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
      expect(startViewTransition).toHaveBeenCalledTimes(1)
      expect(useUIStore.getState().theme).toBe('light')
      expect(document.documentElement).toHaveClass('login-theme-circle')
      await act(async () => finish())
      expect(document.documentElement).not.toHaveClass('login-theme-circle')
    })

    it('with reduced motion swaps at once, without a view transition', () => {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
      const startViewTransition = vi.fn()
      Object.defineProperty(document, 'startViewTransition', { value: startViewTransition, configurable: true, writable: true })
      useUIStore.setState({ theme: 'dark' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
      expect(startViewTransition).not.toHaveBeenCalled()
      expect(useUIStore.getState().theme).toBe('light')
    })
  })
})
