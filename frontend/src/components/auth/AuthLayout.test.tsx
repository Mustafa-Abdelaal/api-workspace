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
    delete (document.body as { animate?: unknown }).animate
    delete (Element.prototype as { animate?: unknown }).animate
    document.querySelectorAll('[data-testid="theme-circle"]').forEach((circle) => circle.remove())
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

  // Two utilities glued into one token generate no CSS at all, and nothing else notices.
  it('gives the Duelist card its panel background and cut corners as separate classes', () => {
    useUIStore.setState({ theme: 'dark' })
    render(
      <AuthLayout>
        <div>form content</div>
      </AuthLayout>,
    )
    const classes = [...screen.getByTestId('auth-card').classList]
    expect(classes).toContain('bg-[var(--d-panel)]')
    expect(classes.some((name) => name.startsWith('[clip-path:polygon('))).toBe(true)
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

  describe('the Rinne Sharingan (ADR-023 §3.10)', () => {
    afterEach(() => {
      act(() => window.postboyEye?.clear())
      vi.useRealTimers()
    })

    function stage(props: Partial<{ signingIn: boolean }> = {}) {
      return <AuthLayout {...props}><div>form content</div></AuthLayout>
    }

    it('is off at first, and the console call turns it on and off', () => {
      render(stage())
      expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
      act(() => window.postboyEye?.())
      expect(screen.getByTestId('sharingan-eye')).toBeInTheDocument()
      act(() => window.postboyEye?.clear())
      // It shrinks back into the portal before it leaves.
      act(() => endAnimation(screen.getByTestId('sharingan-eye'), 'eye-close'))
      expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
    })

    it('typing "naruto" outside a field wakes it; typing it in a field does not', async () => {
      const user = userEvent.setup()
      render(<AuthLayout><input aria-label="Email" /></AuthLayout>)
      await user.type(screen.getByLabelText('Email'), 'naruto')
      expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
      await user.click(document.body)
      await user.keyboard('naruto')
      expect(screen.getByTestId('sharingan-eye')).toBeInTheDocument()
    })

    it('holding the portal for 1.3s wakes it without switching the theme', () => {
      vi.useFakeTimers()
      render(stage())
      const disc = screen.getByTestId('brand-disc')
      fireEvent.pointerDown(disc)
      act(() => {
        vi.advanceTimersByTime(1400)
      })
      fireEvent.pointerUp(disc)
      fireEvent.click(disc)
      expect(screen.getByTestId('sharingan-eye')).toBeInTheDocument()
      expect(useUIStore.getState().theme).toBe('dark')
    })

    it('the crow and the red stars wake it and the portal face grows away', async () => {
      const user = userEvent.setup()
      render(stage())
      await user.click(screen.getByRole('button', { name: 'Crow' }))
      expect(screen.getByTestId('sharingan-eye')).toBeInTheDocument()
      expect(screen.getByTestId('disc-face').className).toContain('scale-[.2]')
      await user.click(screen.getByRole('button', { name: 'Crow' }))
      for (let i = 0; i < 3; i++) await user.click(screen.getAllByRole('button', { name: 'Red star' })[0])
      expect(screen.getByTestId('sharingan-eye')).toBeInTheDocument()
    })

    it('switching to Wanderer turns it off, and in Wanderer every trigger is quiet', async () => {
      const user = userEvent.setup()
      const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
      render(stage())
      act(() => window.postboyEye?.())
      await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
      expect(useUIStore.getState().theme).toBe('light')
      expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Crow' })).not.toBeInTheDocument()
      await user.keyboard('naruto')
      act(() => window.postboyEye?.())
      expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
      expect(info).toHaveBeenCalledTimes(1)
      info.mockRestore()
    })

    it('pulses at once while signing in and the disc does not pulse', () => {
      const { rerender } = render(stage())
      act(() => window.postboyEye?.())
      expect(screen.getByTestId('sharingan-eye').innerHTML).not.toContain('eye-pulse')
      expect(screen.queryByTestId('sharingan-lids')).not.toBeInTheDocument()
      rerender(stage({ signingIn: true }))
      expect(screen.getByTestId('sharingan-eye').innerHTML).toContain('eye-pulse')
      // No delay before the blink: both lids are there the moment Sign in is pressed.
      expect(screen.getByTestId('sharingan-lid-top')).toBeInTheDocument()
      expect(screen.getByTestId('sharingan-lid-bottom')).toBeInTheDocument()
      expect(screen.getByTestId('disc-face').className).not.toContain('disc-pulse')
    })

    it('on success it dives through the pupil once the pulse has finished', async () => {
      vi.useFakeTimers()
      const handle = createRef<AuthStageHandle>()
      const { rerender } = render(<AuthLayout ref={handle}><div>form content</div></AuthLayout>)
      act(() => window.postboyEye?.())
      rerender(<AuthLayout ref={handle} signingIn><div>form content</div></AuthLayout>)
      let done = false
      void handle.current?.enter().then(() => {
        done = true
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500)
      })
      expect(screen.getByTestId('sharingan-eye').className).not.toContain('eye-dive')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500)
      })
      expect(screen.getByTestId('sharingan-eye').className).toContain('eye-dive')
      expect(done).toBe(true)
    })

    it('with reduced motion nothing animates and success is the plain fade', async () => {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
      const handle = createRef<AuthStageHandle>()
      render(<AuthLayout ref={handle} signingIn><div>form content</div></AuthLayout>)
      act(() => window.postboyEye?.())
      expect(screen.getByTestId('sharingan-eye').outerHTML).not.toContain('animate-')
      await act(async () => {
        await handle.current?.enter()
      })
      expect(screen.getByTestId('sharingan-eye').className).not.toContain('eye-dive')
    })
  })

  describe('theme switch: a circle out of the disc (ADR-023 §3.2)', () => {
    /** jsdom has no Web Animations: each `animate` call is held until the test finishes it. */
    function stubAnimate() {
      const finishes: (() => void)[] = []
      const animate = vi.fn(() => ({
        finished: new Promise<void>((resolve) => {
          finishes.push(resolve)
        }),
      }))
      Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true, writable: true })
      return { animate, finish: () => act(async () => finishes.shift()?.()) }
    }

    it('swaps at once where Web Animations are unavailable', async () => {
      const user = userEvent.setup()
      useUIStore.setState({ theme: 'light' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
      expect(useUIStore.getState().theme).toBe('dark')
    })

    it('grows a circle by transform, swaps under it, fades it away, and ignores a second click', async () => {
      const { animate, finish } = stubAnimate()
      useUIStore.setState({ theme: 'dark' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      const toggle = screen.getByRole('button', { name: 'Toggle theme' })
      fireEvent.click(toggle)
      fireEvent.click(toggle)
      expect(animate).toHaveBeenCalledTimes(1)
      expect(animate).toHaveBeenLastCalledWith([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], expect.anything())
      expect(useUIStore.getState().theme).toBe('dark')
      expect(screen.getByTestId('theme-circle')).toBeInTheDocument()

      await finish()
      expect(useUIStore.getState().theme).toBe('light')
      expect(animate).toHaveBeenLastCalledWith([{ opacity: 1 }, { opacity: 0 }], expect.anything())

      // Still ignored during the fade, so a second circle never starts under the first.
      fireEvent.click(toggle)
      expect(animate).toHaveBeenCalledTimes(2)

      await finish()
      expect(screen.queryByTestId('theme-circle')).not.toBeInTheDocument()

      // The next circle holds the lock while it grows.
      fireEvent.click(toggle)
      fireEvent.click(toggle)
      expect(animate).toHaveBeenCalledTimes(3)
      expect(screen.getAllByTestId('theme-circle')).toHaveLength(1)
      await finish()
      expect(useUIStore.getState().theme).toBe('dark')
      await finish()
    })

    it('paints the light circle with the night sky at night, not a daytime cream', async () => {
      const { finish } = stubAnimate()
      useUIStore.setState({ theme: 'dark' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      act(() => window.postboyClock?.set(0))
      fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
      const { backgroundImage } = screen.getByTestId('theme-circle').style
      expect(backgroundImage).toContain('rgb(20, 28, 66)')
      expect(backgroundImage).toContain('rgb(8, 11, 30)')
      await finish()
      await finish()
      act(() => window.postboyClock?.clear())
    })

    it('with reduced motion swaps at once, without a circle', () => {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
      const { animate } = stubAnimate()
      useUIStore.setState({ theme: 'dark' })
      render(<AuthLayout><div>form content</div></AuthLayout>)
      fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
      expect(animate).not.toHaveBeenCalled()
      expect(useUIStore.getState().theme).toBe('light')
    })
  })
})
