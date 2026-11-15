import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createParallax, resetParallax, startSceneLoop } from './sceneLoop'

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('startSceneLoop', () => {
  let frames: FrameRequestCallback[]

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setHidden(false)
  })

  function nextFrame() {
    const pending = frames
    frames = []
    pending.forEach((cb) => cb(0))
  }

  it('draws a frame at once and one per animation frame after', () => {
    const frame = vi.fn()
    const stop = startSceneLoop(frame)
    expect(frame).toHaveBeenCalledTimes(1)
    nextFrame()
    nextFrame()
    expect(frame).toHaveBeenCalledTimes(3)
    stop()
  })

  it('pauses while the tab is hidden and resumes when it shows again', () => {
    const frame = vi.fn()
    const stop = startSceneLoop(frame)
    setHidden(true)
    nextFrame() // the frame already requested sees the hidden tab and stops the loop
    nextFrame()
    expect(frame).toHaveBeenCalledTimes(1)
    expect(frames).toHaveLength(0)

    setHidden(false)
    expect(frame).toHaveBeenCalledTimes(2)
    nextFrame()
    expect(frame).toHaveBeenCalledTimes(3)
    stop()
  })

  it('stops for good: no more frames, and showing the tab does not restart it', () => {
    const frame = vi.fn()
    const stop = startSceneLoop(frame)
    stop()
    nextFrame()
    setHidden(true)
    setHidden(false)
    expect(frame).toHaveBeenCalledTimes(1)
    expect(cancelAnimationFrame).toHaveBeenCalled()
  })
})

describe('createParallax', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 1000)
    vi.stubGlobal('innerHeight', 800)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function offsets(el: HTMLElement): [number, number] {
    const match = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0\)/.exec(el.style.transform)
    if (!match) throw new Error(`no translate in "${el.style.transform}"`)
    return [Number(match[1]), Number(match[2])]
  }

  it('moves nearer layers further, against the pointer, easing toward it', () => {
    const far = document.createElement('div')
    const near = document.createElement('div')
    const parallax = createParallax()
    const layers = [
      { el: far, depth: 8 },
      { el: near, depth: 22 },
    ]
    // Pointer at the right edge: the layers shift left.
    for (let i = 0; i < 200; i++) parallax(layers, { x: 1000, y: 400 })
    const [farX] = offsets(far)
    const [nearX] = offsets(near)
    expect(farX).toBeCloseTo(-4, 1)
    expect(nearX).toBeCloseTo(-11, 1)
  })

  it('never lifts a layer: the pointer at the top leaves it at rest, lower moves it down', () => {
    const layer = document.createElement('div')
    const parallax = createParallax()
    for (let i = 0; i < 200; i++) parallax([{ el: layer, depth: 30 }], { x: 500, y: 0 })
    expect(offsets(layer)[1]).toBeCloseTo(0, 1)
    for (let i = 0; i < 200; i++) parallax([{ el: layer, depth: 30 }], { x: 500, y: 800 })
    expect(offsets(layer)[1]).toBeCloseTo(9, 1)
  })

  it('puts the layers back where they started when the loop stops', () => {
    const layer = document.createElement('div')
    const parallax = createParallax()
    for (let i = 0; i < 50; i++) parallax([{ el: layer, depth: 20 }], { x: 0, y: 800 })
    expect(layer.style.transform).not.toBe('')
    resetParallax([{ el: layer, depth: 20 }, { el: null, depth: 4 }])
    expect(layer.style.transform).toBe('')
  })

  it('settles back to the middle when the pointer leaves the page', () => {
    const layer = document.createElement('div')
    const parallax = createParallax()
    for (let i = 0; i < 200; i++) parallax([{ el: layer, depth: 20 }], { x: 0, y: 0 })
    for (let i = 0; i < 300; i++) parallax([{ el: layer, depth: 20 }], null)
    expect(offsets(layer)[0]).toBeCloseTo(0, 1)
  })
})
