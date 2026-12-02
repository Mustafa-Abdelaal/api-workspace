import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const engineLoaded = vi.hoisted(() => vi.fn())

vi.mock('./engine', async (importOriginal) => {
  engineLoaded()
  return importOriginal()
})

const soundPlay = vi.hoisted(() => vi.fn())

vi.mock('./sound', () => ({
  setVolume: vi.fn(),
  gainFor: () => 1,
  play: soundPlay,
}))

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
    soundPlay.mockClear()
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
    // jsdom has no layout: every element gets a real box, as in a browser.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(10, 10, 40, 20),
    )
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
    expect(store.useUIStore.getState().animeLevel).toBe('off')
    expect(store.useUIStore.getState().animeSound).toBe(false)
    expect(localStorage.getItem('animeEffects')).toBeNull()
  })

  it('keeps the setting after a reload', async () => {
    store.useUIStore.getState().setAnimeEffects(true)
    expect(localStorage.getItem('animeEffects')).toBe('subtle')
    store.useUIStore.getState().setAnimeLevel('crazy')
    store.useUIStore.getState().setAnimeSound(true)
    store.useUIStore.getState().setAnimeVolume(60)

    vi.resetModules()
    const reloaded = await import('@/lib/store')
    expect(reloaded.useUIStore.getState().animeLevel).toBe('crazy')
    expect(reloaded.useUIStore.getState().animeSound).toBe(true)
    expect(reloaded.useUIStore.getState().animeVolume).toBe(60)

    reloaded.resetUIStore()
    expect(reloaded.useUIStore.getState().animeLevel).toBe('off')
    expect(reloaded.useUIStore.getState().animeSound).toBe(false)
    expect(reloaded.useUIStore.getState().animeVolume).toBe(25)
    for (const key of ['animeEffects', 'animeSound', 'animeSoundVolume', 'animeTune']) {
      expect(localStorage.getItem(key)).toBeNull()
    }
  })

  it('the one-switch form keeps a louder level and turns off to off', () => {
    const { setAnimeEffects, setAnimeLevel } = store.useUIStore.getState()
    setAnimeLevel('bold')
    setAnimeEffects(true)
    expect(store.useUIStore.getState().animeLevel).toBe('bold')
    setAnimeEffects(false)
    expect(store.useUIStore.getState().animeLevel).toBe('off')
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

  describe('the order of checks (plan 4.6)', () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

    function target(): HTMLButtonElement {
      const button = document.createElement('button')
      document.body.appendChild(button)
      return button
    }

    function reducedMotion() {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    }

    it('1. level off and sound off: nothing loads and nothing sounds', async () => {
      await sakuga.playEffect(target(), 'run-pass')
      await settle()

      expect(engineLoaded).not.toHaveBeenCalled()
      expect(soundPlay).not.toHaveBeenCalled()
      expect(document.querySelector('canvas')).toBeNull()
    })

    it('2. a new effect plays nothing at Subtle, neither picture nor sound', async () => {
      const { setAnimeLevel, setAnimeSound } = store.useUIStore.getState()
      setAnimeLevel('subtle')
      setAnimeSound(true)

      await sakuga.playEffect(target(), 'tab-switch')
      await settle()

      expect(soundPlay).not.toHaveBeenCalled()
      expect(document.querySelector('canvas')).toBeNull()
    })

    it('2. a new effect plays at Bold', async () => {
      store.useUIStore.getState().setAnimeLevel('bold')

      await sakuga.playEffect(target(), 'tab-switch')

      expect(document.querySelectorAll('canvas')).toHaveLength(1)
    })

    it('2. the request effects draw on one canvas at Bold and pass their options to the engine', async () => {
      store.useUIStore.getState().setAnimeLevel('bold')
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
      const panel = document.createElement('div')
      const status = document.createElement('span')
      const press = document.createElement('button')
      document.body.append(panel, status, press)

      await sakuga.playEffect(status, 'response-slam', { status: 404, panel })
      await sakuga.playEffect(press, 'send-press')

      expect(document.querySelectorAll('canvas')).toHaveLength(1)
      // A 4xx shakes the response panel; the press squashes the button; neither touches the status line itself.
      expect(panel.className).toContain('card-shake')
      expect(press.className).toContain('squash')
      expect(status.className).not.toContain('card-shake')
    })

    it('8. an element with no layout (a collapsed panel) plays nothing', async () => {
      store.useUIStore.getState().setAnimeLevel('bold')
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
      const hidden = document.createElement('div')
      document.body.append(hidden)
      vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 0, 0))

      await sakuga.playEffect(hidden, 'response-slam', { status: 404, panel: hidden })

      expect(document.querySelectorAll('canvas')).toHaveLength(0)
      expect(hidden.className).not.toContain('card-shake')
    })

    it('6. scroll-bump (off until Tune ticks it) bumps its box down at the top edge and up at the bottom edge', async () => {
      store.useUIStore.getState().setAnimeLevel('bold')
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
      const top = document.createElement('div')
      const bottom = document.createElement('div')
      document.body.append(top, bottom)

      await sakuga.playEffect(top, 'scroll-bump', { edge: 'top', force: true })
      await sakuga.playEffect(bottom, 'scroll-bump', { edge: 'bottom', force: true })

      expect(top.className).toContain('bump-down')
      expect(bottom.className).toContain('bump-up')
    })

    it('2. a 2xx response does not shake its panel', async () => {
      store.useUIStore.getState().setAnimeLevel('bold')
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
      const panel = document.createElement('div')
      const status = document.createElement('span')
      document.body.append(panel, status)

      await sakuga.playEffect(status, 'response-slam', { status: 200, panel })

      expect(panel.className).not.toContain('card-shake')
    })

    it('3. sound follows the effect default, and the Tune choice wins', async () => {
      const { setAnimeLevel, setAnimeSound, setAnimeTune } = store.useUIStore.getState()
      setAnimeLevel('subtle')
      setAnimeSound(true)

      await sakuga.playEffect(target(), 'send-ok')
      await settle()
      expect(soundPlay).not.toHaveBeenCalled()

      await sakuga.playEffect(target(), 'run-pass')
      await vi.waitFor(() => expect(soundPlay).toHaveBeenCalledWith('run-pass', expect.stringMatching(/^(wanderer|duelist)$/), 1, expect.anything()))

      setAnimeTune({ effects: {}, sounds: { 'send-ok': true, 'run-pass': false }, stepCombo: true, greenStreak: true })
      soundPlay.mockClear()
      await sakuga.playEffect(target(), 'send-ok')
      await sakuga.playEffect(target(), 'run-pass')
      await settle()
      expect(soundPlay).toHaveBeenCalledTimes(1)
      expect(soundPlay.mock.calls[0][0]).toBe('send-ok')
    })

    it('4. under reduced motion the sound plays and the visual does not', async () => {
      const { setAnimeLevel, setAnimeSound } = store.useUIStore.getState()
      setAnimeLevel('subtle')
      setAnimeSound(true)
      reducedMotion()

      await sakuga.playEffect(target(), 'run-pass')

      await vi.waitFor(() => expect(soundPlay).toHaveBeenCalledTimes(1))
      expect(engineLoaded).not.toHaveBeenCalled()
      expect(document.querySelector('canvas')).toBeNull()
    })

    it('5. level off with sound on: the sound plays, the visual does not', async () => {
      store.useUIStore.getState().setAnimeSound(true)

      await sakuga.playEffect(target(), 'run-pass')

      await vi.waitFor(() => expect(soundPlay).toHaveBeenCalledTimes(1))
      expect(engineLoaded).not.toHaveBeenCalled()
      expect(document.querySelector('canvas')).toBeNull()
    })

    it('6. an effect ticked off or at strength 0 in Tune draws nothing; force draws it', async () => {
      const { setAnimeLevel, setAnimeTune } = store.useUIStore.getState()
      setAnimeLevel('subtle')

      setAnimeTune({ effects: { 'send-ok': { on: false } }, sounds: {}, stepCombo: true, greenStreak: true })
      await sakuga.playEffect(target(), 'send-ok')
      expect(document.querySelector('canvas')).toBeNull()

      setAnimeTune({ effects: { 'send-ok': { strength: 0 } }, sounds: {}, stepCombo: true, greenStreak: true })
      await sakuga.playEffect(target(), 'send-ok')
      expect(document.querySelector('canvas')).toBeNull()

      await sakuga.playEffect(target(), 'send-ok', { force: true })
      expect(document.querySelectorAll('canvas')).toHaveLength(1)
    })

    it('a forced preview with a level draws at that level even while the user is Off, and never loads the sound', async () => {
      expect(store.useUIStore.getState().animeLevel).toBe('off')

      await sakuga.playEffect(target(), 'type-key', { force: true, level: 'bold' })
      expect(document.querySelectorAll('canvas')).toHaveLength(1)

      sakuga.stopEffects()
      document.querySelectorAll('canvas').forEach((c) => c.remove())
      await sakuga.playEffect(target(), 'type-key', { force: true })
      expect(document.querySelector('canvas')).toBeNull()
      expect(soundPlay).not.toHaveBeenCalled()
    })

    it('6. an effect that is off by default stays off until Tune ticks it', async () => {
      store.useUIStore.getState().setAnimeLevel('bold')

      await sakuga.playEffect(target(), 'type-key')
      expect(document.querySelector('canvas')).toBeNull()

      store.useUIStore.getState().setAnimeTune({
        effects: { 'type-key': { on: true } },
        sounds: {},
        stepCombo: true,
        greenStreak: true,
      })
      await sakuga.playEffect({ x: 10, y: 10 }, 'type-key')
      expect(document.querySelectorAll('canvas')).toHaveLength(1)
    })

    it('7. the visual rate limit never stops the sound', async () => {
      const { setAnimeLevel, setAnimeSound, setAnimeTune } = store.useUIStore.getState()
      setAnimeLevel('bold')
      setAnimeSound(true)
      setAnimeTune({ effects: { 'tree-hover': { on: true } }, sounds: {}, stepCombo: true, greenStreak: true })
      const row = target()

      await sakuga.playEffect(row, 'tree-hover')
      for (let i = 0; i < 30; i++) runFrame(16)
      expect(frames).toHaveLength(0)

      // The gap between plays is measured with performance.now, which the fake frame clock does not drive.
      vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 20)
      for (let i = 0; i < 5; i++) await sakuga.playEffect(row, 'tree-hover')

      expect(frames).toHaveLength(0)
      await vi.waitFor(() => expect(soundPlay).toHaveBeenCalledTimes(6))
    })

    it('8. a target that is gone plays nothing; a point plays', async () => {
      store.useUIStore.getState().setAnimeLevel('subtle')
      const gone = target()
      gone.remove()

      await sakuga.playEffect(gone, 'send-ok')
      await sakuga.playEffect(null, 'send-ok')
      expect(document.querySelector('canvas')).toBeNull()

      await sakuga.playEffect({ x: 20, y: 30 }, 'send-ok')
      expect(document.querySelectorAll('canvas')).toHaveLength(1)
    })
  })
})
