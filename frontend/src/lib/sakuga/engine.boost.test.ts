import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activeParticleCount, emit, start, teardown } from './engine'
import { particle } from './kinds'

/** A 2D context that accepts every call and property, so a frame can draw any shape. */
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

describe('engine.start with a level', () => {
  let frames: FrameRequestCallback[]

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      makeContext() as unknown as CanvasRenderingContext2D,
    )
    document.body.innerHTML = '<div id="root"><div id="shell"></div></div>'
  })

  afterEach(() => {
    teardown()
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  // A guard, not a behaviour test: Subtle stays exactly as shipped (plan rule), size or no size.
  it('adds the same particles at Subtle with or without the new size argument', () => {
    start('send-ok', 100, 100, { level: 'subtle' })
    const plain = activeParticleCount()
    teardown()
    start('send-ok', 100, 100, { level: 'subtle', size: { w: 80, h: 30 } })

    expect(activeParticleCount()).toBe(plain)
  })

  it('hides the canvas once nothing is left to draw, and shows it for the next effect', () => {
    start('send-ok', 100, 100, { level: 'subtle' })
    const canvas = document.querySelector('canvas')!
    let at = 0
    for (let i = 0; i < 200 && frames.length > 0; i++) {
      at += 100
      frames.splice(0).forEach((frame) => frame(at))
    }
    expect(activeParticleCount()).toBe(0)
    expect(canvas).toHaveClass('hidden')

    start('send-ok', 100, 100, { level: 'subtle' })
    expect(canvas).not.toHaveClass('hidden')
  })

  it('thins particles over an element that appeared mid-effect, from the next effect on', () => {
    const alphas: number[] = []
    const ctx = makeContext() as Record<string, unknown>
    Object.defineProperty(ctx, 'globalAlpha', { get: () => 1, set: (value: number) => alphas.push(value) })
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    const puff = () => particle('stroke', 100, 100, '#fff', 0, { life: 1000, size: 4 })
    emit([puff()])
    frames.splice(0).forEach((frame) => frame(16))

    const guard = document.createElement('div')
    guard.setAttribute('data-sakuga-protected', '')
    guard.getBoundingClientRect = () => ({ left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 }) as DOMRect
    document.body.appendChild(guard)
    emit([puff()])
    alphas.length = 0
    frames.splice(0).forEach((frame) => frame(32))

    expect(alphas.length).toBeGreaterThan(0)
    expect(Math.max(...alphas)).toBeLessThanOrEqual(0.5)
  })

  it('adds more at Bold than at Subtle: the ring and frame come on top of the burst', () => {
    start('send-ok', 100, 100, { level: 'subtle' })
    const subtle = activeParticleCount()
    teardown()
    start('send-ok', 100, 100, { level: 'bold', size: { w: 80, h: 30 } })

    expect(activeParticleCount()).toBeGreaterThan(subtle * 1.8)
  })

  it('shakes the shell on a failure at Bold and draws a frame without throwing', () => {
    const animate = vi.fn()
    Object.assign(document.getElementById('shell')!, { animate, getAnimations: () => [] })

    start('send-fail', 100, 100, { level: 'bold', size: { w: 80, h: 30 } })

    expect(animate).toHaveBeenCalledTimes(1)
    expect(() => frames.forEach((frame) => frame(16))).not.toThrow()
  })

  it('draws a run pass at Anime opening (art, title card, letterbox bars) without throwing, over 600 ms of slow motion', () => {
    vi.useFakeTimers()
    start('run-pass', 100, 100, { level: 'anime', size: { w: 80, h: 30 } })
    expect(activeParticleCount()).toBeGreaterThan(0)

    let at = 0
    for (let i = 0; i < 40; i++) {
      at += 16
      const pending = frames
      frames = []
      expect(() => pending.forEach((frame) => frame(at))).not.toThrow()
    }
    // The freeze lets go after its 520 ms.
    vi.advanceTimersByTime(521)
  })

  it('freezes a run pass at Anime opening: extra shapes join it, a probe barely ages for 500 ms, then ages normally', () => {
    // Fake only the timers: the test drives the frames itself through its requestAnimationFrame stub.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    start('run-pass', 100, 100, { level: 'crazy' })
    const crazy = activeParticleCount()
    teardown()
    start('run-pass', 100, 100, { level: 'anime' })
    // Anime opening adds the art, the letterbox bars and the title card on top of Go crazy's shapes.
    expect(activeParticleCount()).toBeGreaterThan(crazy)

    const probe = particle('puff', 0, 0, '#fff', 0, { life: 200 })
    emit([probe])
    let at = 0
    const run = (steps: number) => {
      for (let i = 0; i < steps; i++) {
        at += 16
        const pending = frames
        frames = []
        pending.forEach((frame) => frame(at))
      }
    }
    run(31)
    // About 500 ms of frames at time scale 0.05: the probe has aged about 25 ms, not 500.
    expect(probe.age).toBeLessThan(40)

    vi.advanceTimersByTime(521)
    run(5)
    // The freeze has let go: the probe now ages at full speed.
    expect(probe.age).toBeGreaterThan(60)
  })
})
