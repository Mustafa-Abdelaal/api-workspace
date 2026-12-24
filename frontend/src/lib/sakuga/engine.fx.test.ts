import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeParticleCount,
  chromaSplit,
  emit,
  flashEvent,
  impactFrame,
  MAX_PARTICLES,
  pop,
  setTimeScale,
  shakeScreen,
  start,
  teardown,
} from './engine'
import { spawnScaled, type Particle, type Shape } from './kinds'

/** A context that records every call and accepts any property: the new shapes use many. */
function makeContext() {
  const store: Record<string | symbol, unknown> = { globalAlpha: 1 }
  return new Proxy(store, {
    get: (target, key) => (key in target ? target[key] : (target[key] = vi.fn())),
    set: (target, key, value) => {
      target[key] = value
      return true
    },
  })
}

function particle(shape: Shape, extra: Partial<Particle> = {}): Particle {
  return {
    x0: 100, y0: 100, vx: 0, vy: 0, gravity: 0, age: 0, life: 400, size: 10, angle: 0.3,
    colour: '#ffffff', shape, hold: 0, w: 80, h: 40, x1: 200, y1: 150, r0: 10, r1: 90,
    grow: 20, lw: 2, seed: 1, text: '勝利', sub: 'VICTORY', a0: 0.5, ...extra,
  }
}

const NEW_SHAPES: Shape[] = ['ring', 'frame', 'brackets', 'slash', 'speedline', 'flash', 'bar', 'title', 'letterbox']
/** Wanderer, Duelist, round Duelist ring, ink wedge, and the full-frame variant (no width). */
const VARIANTS: Array<Partial<Particle>> = [
  {},
  { glow: '#00ffff', outline: '#eeeeee' },
  { glow: '#00ffff', round: true },
  { hold: 40, wedge: true, outline: '#111111', glow: '#cc6600' },
  { w: 0, h: 0 },
]

describe('sakuga engine: Bold-and-up shapes, budget and time', () => {
  let frames: FrameRequestCallback[]
  let now: number

  beforeEach(() => {
    frames = []
    now = 0
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      makeContext() as unknown as CanvasRenderingContext2D,
    )
  })

  afterEach(() => {
    teardown()
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function runFrame(dt = 16) {
    now += dt
    const pending = frames
    frames = []
    for (const frame of pending) frame(now)
  }

  it.each(NEW_SHAPES)('draws a %s without throwing at birth, mid-life and the end', (shape) => {
    for (const variant of VARIANTS) {
      for (const at of [0, 0.5, 0.97]) {
        const item = particle(shape, variant)
        item.age = Math.max(0, item.life * at - 16)
        emit([item])
        expect(() => runFrame(16)).not.toThrow()
        teardown()
      }
    }
  })

  it('caps the particles at 520', () => {
    emit(Array.from({ length: 700 }, () => particle('puff', { life: 5000 })))

    expect(MAX_PARTICLES).toBe(520)
    expect(activeParticleCount()).toBe(520)
  })

  it('skips a 4th flash event inside 1000 ms, and allows one again after', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(5000)

    expect([flashEvent(), flashEvent(), flashEvent(), flashEvent()]).toEqual([true, true, true, false])

    clock.mockReturnValue(5999)
    expect(flashEvent()).toBe(false)
    clock.mockReturnValue(6000)
    expect(flashEvent()).toBe(true)
  })

  it('counts a full-frame flash and a title card, not a small flash; the rest of the effect plays', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1)
    emit([particle('puff'), ...Array.from({ length: 5 }, () => particle('flash', { w: 0 }))])
    expect(activeParticleCount()).toBe(1 + 3)

    teardown()
    vi.spyOn(performance, 'now').mockReturnValue(1)
    emit([...Array.from({ length: 5 }, () => particle('flash', { w: 10, h: 10 }))])
    expect(activeParticleCount()).toBe(5)

    teardown()
    vi.spyOn(performance, 'now').mockReturnValue(1)
    emit([particle('title'), particle('title'), particle('title'), particle('title')])
    expect(activeParticleCount()).toBe(3)
  })

  it('draws no title card over an open dialog', () => {
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)

    emit([particle('title'), particle('puff')])

    expect(activeParticleCount()).toBe(1)
  })

  it.each(['[role="dialog"]', '[data-sakuga-protected]'])('draws at alpha 0.5 at most inside a protected area (%s)', (selector) => {
    const alphaAtArc: number[] = []
    const recorder = makeContext()
    recorder.arc = (() => alphaAtArc.push(recorder.globalAlpha as number)) as unknown as never
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      recorder as unknown as CanvasRenderingContext2D,
    )
    const area = document.createElement('div')
    if (selector.startsWith('[role')) area.setAttribute('role', 'dialog')
    else area.setAttribute('data-sakuga-protected', '')
    vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 400))
    document.body.appendChild(area)

    emit([particle('puff', { x0: 100, y0: 100, life: 5000, alpha: 2 })])
    runFrame(16)
    expect(alphaAtArc.length).toBeGreaterThan(0)
    expect(Math.max(...alphaAtArc)).toBeLessThanOrEqual(0.5)

    alphaAtArc.length = 0
    teardown()
    emit([particle('puff', { x0: 900, y0: 900, life: 5000, alpha: 2 })])
    runFrame(16)
    expect(Math.max(...alphaAtArc)).toBeGreaterThan(0.5)
  })

  it('time scale 0.05 slows ages; the title card and letterbox keep real time', () => {
    const puff = particle('puff', { life: 5000 })
    const title = particle('title', { life: 5000 })
    setTimeScale(0.05)
    emit([puff, title])

    runFrame(16)

    expect(puff.age).toBeCloseTo(0.8, 5)
    expect(title.age).toBe(16)
  })

  it('teardown puts the time scale back to 1', () => {
    setTimeScale(0.05)
    teardown()
    const puff = particle('puff', { life: 5000 })
    emit([puff])

    runFrame(16)

    expect(puff.age).toBe(16)
  })

  it('drag makes a burst fly out fast and settle', () => {
    const context = makeContext()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
    const plain = particle('spark', { vx: 1, life: 5000, age: 184, size: 2 })
    const dragged = particle('spark', { vx: 1, life: 5000, age: 184, size: 2, drag: 0.003, y0: 300 })
    emit([plain, dragged])

    runFrame(16)

    const arcs = (context.arc as ReturnType<typeof vi.fn>).mock.calls
    expect(arcs[0][0]).toBeCloseTo(100 + 200, 3)
    expect(arcs[1][0]).toBeCloseTo(100 + (1 - Math.exp(-0.003 * 200)) / 0.003, 3)
  })

  describe('level multipliers', () => {
    it('Subtle at full strength is exactly spawn()', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
      const plain = spawnScaled('send-ok', 'wanderer', 50, 60)
      const subtle = spawnScaled('send-ok', 'wanderer', 50, 60, 'subtle', 1)

      expect(subtle).toEqual(plain)
    })

    it('Bold makes more, bigger, longer and faster particles, with drag on bursts', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
      const subtle = spawnScaled('send-ok', 'duelist', 50, 60)
      const bold = spawnScaled('send-ok', 'duelist', 50, 60, 'bold', 1)

      expect(bold.length).toBeGreaterThan(subtle.length * 1.5)
      expect(bold[0].size).toBeCloseTo(subtle[0].size * 1.4, 5)
      expect(bold[0].life).toBeGreaterThan(subtle[0].life)
      expect(bold[0].drag).toBeGreaterThan(0)
      expect(subtle[0].drag).toBeUndefined()
    })

    it('keeps Bold effects within about 700 ms, but lets Anime opening run longer', () => {
      const lives = (level: 'bold' | 'crazy' | 'anime') =>
        Math.max(...spawnScaled('run-pass', 'wanderer', 50, 60, level, 1).map((item) => item.life))

      expect(lives('bold')).toBeLessThanOrEqual(700)
      expect(lives('crazy')).toBeLessThanOrEqual(800)
      expect(lives('anime')).toBeGreaterThan(800)
    })

    it('strength thins a burst and keeps its lettering; run-charge still lands on its target', () => {
      const half = spawnScaled('run-pass', 'wanderer', 50, 60, 'subtle', 0.5)
      const full = spawnScaled('run-pass', 'wanderer', 50, 60)
      expect(half.length).toBeLessThan(full.length)
      expect(half.some((item) => item.shape === 'text')).toBe(true)

      for (const item of spawnScaled('run-charge', 'wanderer', 50, 60, 'crazy', 1)) {
        const x = item.x0 + item.vx * item.life
        const y = item.y0 + item.vy * item.life
        expect(x).toBeCloseTo(50, 3)
        expect(y).toBeCloseTo(60, 3)
      }
    })
  })

  describe('whole-window and element animations', () => {
    function shell(): HTMLElement {
      const root = document.createElement('div')
      root.id = 'root'
      const app = document.createElement('div')
      root.appendChild(app)
      document.body.appendChild(root)
      return app
    }

    it('shakes the app shell by a transform animation with the nearest amplitude', () => {
      const app = shell()
      const cancel = vi.fn()
      const animate = vi.fn()
      Object.assign(app, { animate, getAnimations: () => [{ id: 'sakuga-screen-shake', cancel }] })

      shakeScreen(13)

      expect(cancel).toHaveBeenCalled()
      expect(animate).toHaveBeenCalledWith(
        expect.arrayContaining([{ offset: 0.12, transform: 'translate(-12px, 4.800000000000001px)' }]),
        expect.objectContaining({ id: 'sakuga-screen-shake' }),
      )
      expect(app.className).toBe('')
    })

    it('plays the impact frame and chromatic split inside the flash budget', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      vi.spyOn(performance, 'now').mockReturnValue(10_000)
      const app = shell()

      impactFrame()
      expect(app.className).toContain('sakuga-impact')
      chromaSplit()
      expect(app.className).toContain('sakuga-chroma')

      vi.advanceTimersByTime(500)
      vi.spyOn(performance, 'now').mockReturnValue(10_500)
      // Two events used so far plus one more is the third; the one after it is over the budget.
      expect(flashEvent()).toBe(true)
      chromaSplit()
      expect(app.className).toBe('')
    })

    it('allows one impact frame per 1200 ms', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const clock = vi.spyOn(performance, 'now').mockReturnValue(20_000)
      const app = shell()

      impactFrame()
      vi.advanceTimersByTime(500)
      clock.mockReturnValue(20_700)
      impactFrame()
      expect(app.className).toBe('')

      clock.mockReturnValue(21_300)
      impactFrame()
      expect(app.className).toContain('sakuga-impact')
    })

    it('does nothing to a missing shell, and a pop is a class on its element', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      expect(() => shakeScreen(6)).not.toThrow()

      const element = document.createElement('div')
      pop(element, 'squash')
      expect(element.className).toContain('squash')
      vi.advanceTimersByTime(500)
      expect(element.className).toBe('')
    })
  })

  it('start() still mounts one canvas and plays the shipped nine', () => {
    start('send-ok', 10, 20)

    expect(document.querySelectorAll('canvas')).toHaveLength(1)
    expect(activeParticleCount()).toBeGreaterThan(0)
  })
})
