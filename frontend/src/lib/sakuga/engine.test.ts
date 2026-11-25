import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activeParticleCount, MAX_PARTICLES, start, teardown } from './engine'

interface FakeContext {
  setTransform: ReturnType<typeof vi.fn>
  clearRect: ReturnType<typeof vi.fn>
  beginPath: ReturnType<typeof vi.fn>
  arc: ReturnType<typeof vi.fn>
  fill: ReturnType<typeof vi.fn>
  save: ReturnType<typeof vi.fn>
  restore: ReturnType<typeof vi.fn>
  fillStyle: string
  globalAlpha: number
}

function makeFakeContext(): FakeContext {
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillStyle: '',
    globalAlpha: 1,
  }
}

describe('sakuga engine', () => {
  let frames: FrameRequestCallback[]
  let frameIds: Map<number, FrameRequestCallback>
  let nextFrameId: number
  let now: number

  beforeEach(() => {
    frames = []
    frameIds = new Map()
    nextFrameId = 0
    now = 0
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = ++nextFrameId
      frameIds.set(id, cb)
      frames.push(cb)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      const cb = frameIds.get(id)
      if (!cb) return
      frameIds.delete(id)
      frames = frames.filter((frame) => frame !== cb)
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      makeFakeContext() as unknown as CanvasRenderingContext2D,
    )
  })

  afterEach(() => {
    teardown()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function runFrame(dt = 16) {
    now += dt
    const pending = frames
    frames = []
    frameIds.clear()
    for (const frame of pending) frame(now)
  }

  it('mounts one hidden, click-through canvas however many effects play', () => {
    start('burst', 10, 10)
    start('burst', 20, 20)

    const canvases = document.querySelectorAll('canvas')
    expect(canvases).toHaveLength(1)
    expect(canvases[0].getAttribute('aria-hidden')).toBe('true')
    expect(canvases[0].className).toContain('pointer-events-none')
    expect(canvases[0].className).toContain('h-full w-full')
  })

  it('stops the frame loop once the effect has ended', () => {
    start('burst', 10, 10)
    expect(frames).toHaveLength(1)

    for (let i = 0; i < 30; i++) runFrame(16)

    expect(activeParticleCount()).toBe(0)
    expect(frames).toHaveLength(0)

    start('burst', 10, 10)
    expect(frames).toHaveLength(1)
  })

  it('never holds more than the particle cap', () => {
    for (let i = 0; i < 20; i++) start('burst', 0, 0)

    expect(activeParticleCount()).toBe(MAX_PARTICLES)
  })

  it('re-mounts the canvas after something removed it, and teardown removes it', () => {
    start('burst', 0, 0)
    expect(document.querySelectorAll('canvas')).toHaveLength(1)

    document.body.innerHTML = ''
    start('burst', 0, 0)
    expect(document.querySelectorAll('canvas')).toHaveLength(1)

    teardown()
    expect(document.querySelectorAll('canvas')).toHaveLength(0)
    expect(frames).toHaveLength(0)
  })
})
