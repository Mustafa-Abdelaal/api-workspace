import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const engineLoaded = vi.hoisted(() => vi.fn())

vi.mock('./engine', async (importOriginal) => {
  engineLoaded()
  return importOriginal()
})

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

describe('sakuga settings and playEffect', () => {
  let store: typeof import('@/lib/store')
  let sakuga: typeof import('./index')
  let frames: FrameRequestCallback[]
  let frameIds: Map<number, FrameRequestCallback>
  let nextFrameId: number
  let now: number

  beforeEach(async () => {
    vi.resetModules()
    engineLoaded.mockClear()
    localStorage.clear()
    store = await import('@/lib/store')
    store.resetUIStore()
    sakuga = await import('./index')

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

  afterEach(async () => {
    const engine = await vi.importActual<typeof import('./engine')>('./engine')
    engine.teardown()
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

  it('is off by default', () => {
    expect(store.useUIStore.getState().animeEffects).toBe(false)
    expect(localStorage.getItem('animeEffects')).toBeNull()
  })

  it('keeps the setting after a reload', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    expect(localStorage.getItem('animeEffects')).toBe('on')

    vi.resetModules()
    const reloaded = await import('@/lib/store')
    expect(reloaded.useUIStore.getState().animeEffects).toBe(true)

    reloaded.resetUIStore()
    expect(reloaded.useUIStore.getState().animeEffects).toBe(false)
    expect(localStorage.getItem('animeEffects')).toBeNull()
  })

  it('with it off, never loads the engine and mounts no canvas', async () => {
    const button = document.createElement('button')
    document.body.appendChild(button)

    await sakuga.playEffect(button, 'burst')

    expect(engineLoaded).not.toHaveBeenCalled()
    expect(document.querySelector('canvas')).toBeNull()
  })

  it('with reduced motion, nothing plays', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    const button = document.createElement('button')
    document.body.appendChild(button)

    await sakuga.playEffect(button, 'burst')

    expect(engineLoaded).not.toHaveBeenCalled()
    expect(document.querySelector('canvas')).toBeNull()
    expect(frames).toHaveLength(0)
  })

  it('with it on, plays on one canvas and stops when the effect ends', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
    const button = document.createElement('button')
    document.body.appendChild(button)

    await sakuga.playEffect(button, 'burst')
    await sakuga.playEffect(button, 'burst')

    expect(engineLoaded).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('canvas')).toHaveLength(1)

    for (let i = 0; i < 30; i++) runFrame(16)

    expect(frames).toHaveLength(0)
  })

  it('does not play when the setting is turned off while the engine is loading', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
    const button = document.createElement('button')
    document.body.appendChild(button)

    const playing = sakuga.playEffect(button, 'burst')
    store.useUIStore.getState().setAnimeEffects(false)
    await playing

    expect(document.querySelector('canvas')).toBeNull()
    expect(frames).toHaveLength(0)
  })
})
