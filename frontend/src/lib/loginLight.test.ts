import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { coverWithLoginLight, fadeLoginLight } from './loginLight'

const disc = { left: 100, top: 40, width: 118, height: 118 } as DOMRect

function light(): HTMLElement | null {
  return document.querySelector('[data-testid="login-light"]')
}

describe('loginLight', () => {
  afterEach(() => {
    fadeLoginLight()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('without the Web Animations API (jsdom, old browsers)', () => {
    it('resolves at once and draws nothing, so sign-in never waits on the light', async () => {
      await coverWithLoginLight({ disc, world: 'wanderer', reducedMotion: false })
      expect(light()).not.toBeInTheDocument()
    })
  })

  describe('with the Web Animations API', () => {
    let animate: ReturnType<typeof vi.fn>

    beforeEach(() => {
      animate = vi.fn(() => ({ finished: Promise.resolve() }))
      Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true })
    })

    afterEach(() => {
      delete (HTMLElement.prototype as { animate?: unknown }).animate
    })

    it('opens the eyelid, swells the light from the disc and leaves the screen covered', async () => {
      const onSwell = vi.fn()
      await coverWithLoginLight({ disc, world: 'duelist', reducedMotion: false, onSwell })
      const root = light()
      expect(root).toBeInTheDocument()
      expect(root).toHaveAttribute('aria-hidden', 'true')
      expect(onSwell).toHaveBeenCalledTimes(1)
      // The lid rolls up from the bottom edge (clip-path inset from 100% to 0%).
      const keyframeSets = animate.mock.calls.map((call) => JSON.stringify(call[0]))
      expect(keyframeSets.some((k) => k.includes('inset(100% 0 0 0)'))).toBe(true)
      // The swell starts at the disc's own radius, centred on the disc.
      expect(keyframeSets.some((k) => k.includes('circle(59px at 159px 99px)'))).toBe(true)
    })

    it('dives through the Sharingan: black swells from the pupil, with no eyelid', async () => {
      const onSwell = vi.fn()
      await coverWithLoginLight({
        disc,
        world: 'duelist',
        reducedMotion: false,
        onSwell,
        dive: { x: 200, y: 190, radius: 24 },
      })
      expect(onSwell).toHaveBeenCalledTimes(1)
      const keyframeSets = animate.mock.calls.map((call) => JSON.stringify(call[0]))
      expect(keyframeSets.some((k) => k.includes('circle(24px at 200px 190px)'))).toBe(true)
      expect(keyframeSets.some((k) => k.includes('inset(100% 0 0 0)'))).toBe(false)
      expect(light()?.querySelector('.bg-black')).toBeInTheDocument()
    })

    it('with reduced motion a dive is ignored: the plain fade', async () => {
      await coverWithLoginLight({ disc, world: 'duelist', reducedMotion: true, dive: { x: 200, y: 190, radius: 24 } })
      expect(light()?.querySelector('.bg-black')).not.toBeInTheDocument()
    })

    it('with reduced motion is a plain fade: no eyelid and no swell', async () => {
      const onSwell = vi.fn()
      await coverWithLoginLight({ disc, world: 'wanderer', reducedMotion: true, onSwell })
      expect(light()).toBeInTheDocument()
      expect(onSwell).not.toHaveBeenCalled()
      const keyframeSets = animate.mock.calls.map((call) => JSON.stringify(call[0]))
      expect(keyframeSets).toEqual([JSON.stringify([{ opacity: 0 }, { opacity: 1 }])])
    })

    it('fades onto the workspace and removes itself', async () => {
      await coverWithLoginLight({ disc, world: 'wanderer', reducedMotion: false })
      fadeLoginLight()
      await vi.waitFor(() => expect(light()).not.toBeInTheDocument())
    })

    it('fades itself if nothing else does, so it never stays over the page', async () => {
      vi.useFakeTimers()
      await coverWithLoginLight({ disc, world: 'wanderer', reducedMotion: true })
      expect(light()).toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(1600)
      expect(light()).not.toBeInTheDocument()
    })

    it('a second sign-in replaces the first light rather than stacking a new one', async () => {
      await coverWithLoginLight({ disc, world: 'wanderer', reducedMotion: true })
      await coverWithLoginLight({ disc, world: 'wanderer', reducedMotion: true })
      expect(document.querySelectorAll('[data-testid="login-light"]')).toHaveLength(1)
    })
  })
})
