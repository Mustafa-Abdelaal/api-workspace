import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activeParticleCount, MAX_PARTICLES, shake, start, teardown } from './engine'

type EffectKind = 'send-ok' | 'send-fail' | 'save'
type World = 'wanderer' | 'duelist'

/** Fake token values per world: distinct rgb() strings, so a recorded colour names its world. */
const TOKENS: Record<World, Record<string, string>> = {
  wanderer: {
    '--primary': 'rgb(1, 1, 1)',
    '--w-line': 'rgb(2, 2, 2)',
    '--destructive': 'rgb(3, 3, 3)',
    '--foreground': 'rgb(4, 4, 4)',
    '--w-dune-near': 'rgb(5, 5, 5)',
    '--background': 'rgb(6, 6, 6)',
  },
  duelist: {
    '--destructive': 'rgb(7, 7, 7)',
    '--d-gold': 'rgb(8, 8, 8)',
    '--primary': 'rgb(9, 9, 9)',
    '--d-text': 'rgb(10, 10, 10)',
    '--background': 'rgb(11, 11, 11)',
  },
}

/** The tokens each kind draws with: its accent (danger on a failed send) plus its dust/trim. */
const EXPECTED: Record<World, Record<EffectKind, string[]>> = {
  wanderer: {
    'send-ok': ['rgb(1, 1, 1)', 'rgb(2, 2, 2)'],
    'send-fail': ['rgb(3, 3, 3)', 'rgb(5, 5, 5)'],
    save: ['rgb(2, 2, 2)', 'rgb(1, 1, 1)'],
  },
  duelist: {
    'send-ok': ['rgb(9, 9, 9)', 'rgb(8, 8, 8)'],
    'send-fail': ['rgb(7, 7, 7)', 'rgb(9, 9, 9)'],
    save: ['rgb(9, 9, 9)', 'rgb(8, 8, 8)'],
  },
}

const OTHER_WORLD: Record<World, World> = { wanderer: 'duelist', duelist: 'wanderer' }

const PAIRS: Array<[EffectKind, World]> = [
  ['send-ok', 'wanderer'],
  ['send-fail', 'wanderer'],
  ['save', 'wanderer'],
  ['send-ok', 'duelist'],
  ['send-fail', 'duelist'],
  ['save', 'duelist'],
]

function makeRecordingContext() {
  const colours: string[] = []
  const alphas: number[] = []
  const texts: Array<{ text: string; x: number; y: number }> = []
  /** The alpha each circle (a puff, or a Duelist spark's head) was drawn at. */
  const arcAlphas: number[] = []
  const context = {
    colours,
    alphas,
    texts,
    arcAlphas,
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(() => {
      arcAlphas.push(alpha)
    }),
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
    fillText: vi.fn((text: string, x: number, y: number) => {
      texts.push({ text, x, y })
    }),
    font: '',
    textAlign: '',
    lineWidth: 1,
    lineCap: '',
    shadowBlur: 0,
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    globalAlpha: 1,
  }
  for (const key of ['fillStyle', 'strokeStyle', 'shadowColor'] as const) {
    let value = ''
    Object.defineProperty(context, key, {
      get: () => value,
      set: (next: string) => {
        value = next
        colours.push(next)
      },
    })
  }
  let alpha = 1
  Object.defineProperty(context, 'globalAlpha', {
    get: () => alpha,
    set: (next: number) => {
      alpha = next
      alphas.push(next)
    },
  })
  return context
}

function setWorld(world: World) {
  document.documentElement.classList.toggle('dark', world === 'duelist')
}

describe('sakuga engine', () => {
  let frames: FrameRequestCallback[]
  let frameIds: Map<number, FrameRequestCallback>
  let nextFrameId: number
  let now: number
  let context: ReturnType<typeof makeRecordingContext>

  beforeEach(() => {
    document.documentElement.classList.remove('dark')
    frames = []
    frameIds = new Map()
    nextFrameId = 0
    now = 0
    context = makeRecordingContext()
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
      context as unknown as CanvasRenderingContext2D,
    )
    // jsdom does not see index.css, so the tokens come from the fake palette above.
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () =>
        ({
          getPropertyValue: (name: string) =>
            (document.documentElement.classList.contains('dark')
              ? TOKENS.duelist
              : TOKENS.wanderer)[name] ?? '',
        }) as unknown as CSSStyleDeclaration,
    )
  })

  afterEach(() => {
    teardown()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.documentElement.classList.remove('dark')
  })

  function runFrame(dt = 16) {
    now += dt
    const pending = frames
    frames = []
    frameIds.clear()
    for (const frame of pending) frame(now)
  }

  it('mounts one hidden, click-through canvas however many effects play', () => {
    start('send-ok', 10, 10)
    start('send-ok', 20, 20)

    const canvases = document.querySelectorAll('canvas')
    expect(canvases).toHaveLength(1)
    expect(canvases[0].getAttribute('aria-hidden')).toBe('true')
    expect(canvases[0].className).toContain('pointer-events-none')
    expect(canvases[0].className).toContain('h-full w-full')
  })

  it('stops the frame loop once the effect has ended', () => {
    start('send-ok', 10, 10)
    expect(frames).toHaveLength(1)

    for (let i = 0; i < 30; i++) runFrame(16)

    expect(activeParticleCount()).toBe(0)
    expect(frames).toHaveLength(0)

    start('send-ok', 10, 10)
    expect(frames).toHaveLength(1)
  })

  it('never holds more than the particle cap', () => {
    // The cap is 520 now (docs/plans/SAKUGA-FX-2.md 4.2); 40 sends are more than it holds.
    for (let i = 0; i < 40; i++) start('send-ok', 0, 0)

    expect(activeParticleCount()).toBe(MAX_PARTICLES)
  })

  it('re-mounts the canvas after something removed it, and teardown removes it', () => {
    start('send-ok', 0, 0)
    expect(document.querySelectorAll('canvas')).toHaveLength(1)

    document.body.innerHTML = ''
    start('send-ok', 0, 0)
    expect(document.querySelectorAll('canvas')).toHaveLength(1)

    teardown()
    expect(document.querySelectorAll('canvas')).toHaveLength(0)
    expect(frames).toHaveLength(0)
  })

  it.each(PAIRS)("%s in %s draws with that world's colours", (kind, world) => {
    setWorld(world)
    start(kind, 100, 100)
    runFrame()
    runFrame()

    for (const expected of EXPECTED[world][kind]) {
      expect(context.colours).toContain(expected)
    }
    for (const other of Object.values(TOKENS[OTHER_WORLD[world]])) {
      expect(context.colours).not.toContain(other)
    }
  })

  it.each(PAIRS)('%s in %s ends within 400 ms', (kind, world) => {
    setWorld(world)
    start(kind, 100, 100)

    expect(activeParticleCount()).toBeGreaterThan(0)

    for (let elapsed = 0; elapsed < 400; elapsed += 16) runFrame(16)

    expect(activeParticleCount()).toBe(0)
    expect(frames).toHaveLength(0)
  })

  it.each(PAIRS)('%s in %s stays under the particle cap alone', (kind, world) => {
    setWorld(world)
    start(kind, 0, 0)

    expect(activeParticleCount()).toBeGreaterThan(0)
    expect(activeParticleCount()).toBeLessThanOrEqual(30)
  })

  it.each(PAIRS)('%s in %s letters nothing and is never opaque', (kind, world) => {
    setWorld(world)
    start(kind, 100, 200)
    runFrame()
    runFrame()

    expect(context.texts).toHaveLength(0)
    expect(context.alphas.length).toBeGreaterThan(0)
    for (const alpha of context.alphas) expect(alpha).toBeLessThanOrEqual(0.9)
  })

  it('draws Wanderer dust puffs at half strength at most, so the label reads through', () => {
    for (const kind of ['send-ok', 'send-fail', 'save'] as const) {
      start(kind, 100, 200)
      runFrame()
    }

    expect(context.arcAlphas.length).toBeGreaterThan(0)
    for (const alpha of context.arcAlphas) expect(alpha).toBeLessThanOrEqual(0.5)
  })

  it('shake adds the shake class and removes it by 400 ms', () => {
    vi.useFakeTimers()
    const button = document.createElement('button')

    shake(button)

    expect(button.className).toContain('animate-[card-shake_0.4s_')
    vi.advanceTimersByTime(400)
    expect(button.className).not.toContain('card-shake')
  })

  it('restarts the shake on a second call and still clears it', () => {
    vi.useFakeTimers()
    const button = document.createElement('button')

    shake(button)
    vi.advanceTimersByTime(300)
    shake(button)
    vi.advanceTimersByTime(300)

    expect(button.className).toContain('card-shake')

    vi.advanceTimersByTime(100)
    expect(button.className).not.toContain('card-shake')
  })

  it("ignores a child's own animation ending while the shake runs", () => {
    vi.useFakeTimers()
    const button = document.createElement('button')
    const icon = document.createElement('span')
    button.appendChild(icon)

    shake(button)
    icon.dispatchEvent(new Event('animationend', { bubbles: true }))

    expect(button.className).toContain('card-shake')

    button.dispatchEvent(new Event('animationend'))
    expect(button.className).not.toContain('card-shake')
  })
})
