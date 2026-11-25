import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const engineLoaded = vi.hoisted(() => vi.fn())

vi.mock('./engine', async (importOriginal) => {
  engineLoaded()
  return importOriginal()
})

function makeFakeContext() {
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    strokeText: vi.fn(),
    fillText: vi.fn(),
    font: '',
    textAlign: '',
    lineWidth: 1,
    lineCap: '',
    shadowBlur: 0,
    shadowColor: '',
    fillStyle: '',
    strokeStyle: '',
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

    await sakuga.playEffect(button, 'send-ok')

    expect(engineLoaded).not.toHaveBeenCalled()
    expect(document.querySelector('canvas')).toBeNull()
  })

  it('with reduced motion, no kind plays or shakes', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))

    for (const kind of ['send-ok', 'send-fail', 'save'] as const) {
      const button = document.createElement('button')
      document.body.appendChild(button)

      await sakuga.playEffect(button, kind)

      expect(engineLoaded).not.toHaveBeenCalled()
      expect(document.querySelector('canvas')).toBeNull()
      expect(frames).toHaveLength(0)
      expect(button.className).not.toContain('card-shake')
    }
  })

  it('with it on, plays on one canvas and stops when the effect ends', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
    const button = document.createElement('button')
    document.body.appendChild(button)

    await sakuga.playEffect(button, 'send-ok')
    await sakuga.playEffect(button, 'send-ok')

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

    const playing = sakuga.playEffect(button, 'send-ok')
    store.useUIStore.getState().setAnimeEffects(false)
    await playing

    expect(document.querySelector('canvas')).toBeNull()
    expect(frames).toHaveLength(0)
  })

  it('a failed send shakes its target; a good send and a save do not', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))

    const failed = document.createElement('button')
    const ok = document.createElement('button')
    const saved = document.createElement('button')
    document.body.append(failed, ok, saved)

    await sakuga.playEffect(failed, 'send-fail')
    await sakuga.playEffect(ok, 'send-ok')
    await sakuga.playEffect(saved, 'save')

    expect(failed.className).toContain('card-shake')
    expect(ok.className).not.toContain('card-shake')
    expect(saved.className).not.toContain('card-shake')
  })

  it('a failed run shakes its target; run-pass, run-charge, toast, tick and theme do not', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))

    const failed = document.createElement('button')
    const passed = document.createElement('button')
    const charging = document.createElement('button')
    const toast = document.createElement('button')
    const tick = document.createElement('button')
    const theme = document.createElement('button')
    document.body.append(failed, passed, charging, toast, tick, theme)

    await sakuga.playEffect(failed, 'run-fail')
    await sakuga.playEffect(passed, 'run-pass')
    await sakuga.playEffect(charging, 'run-charge')
    await sakuga.playEffect(toast, 'toast')
    await sakuga.playEffect(tick, 'tick')
    await sakuga.playEffect(theme, 'theme')

    expect(failed.className).toContain('card-shake')
    expect(passed.className).not.toContain('card-shake')
    expect(charging.className).not.toContain('card-shake')
    expect(toast.className).not.toContain('card-shake')
    expect(tick.className).not.toContain('card-shake')
    expect(theme.className).not.toContain('card-shake')
  })
})
