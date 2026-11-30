import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawn, spawnScaled, type Particle, type World } from './kinds'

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

type NewKind = 'run-pass' | 'run-fail' | 'run-charge' | 'toast' | 'tick' | 'theme'

const KINDS: NewKind[] = ['run-pass', 'run-fail', 'run-charge', 'toast', 'tick', 'theme']
const WORLDS: World[] = ['wanderer', 'duelist']
const PAIRS: Array<[NewKind, World]> = KINDS.flatMap((kind) =>
  WORLDS.map((world): [NewKind, World] => [kind, world]),
)

/** Each kind's exact particle count (including its lettering, when it has one). */
const PARTICLE_COUNTS: Record<World, Record<NewKind, number>> = {
  wanderer: {
    'run-pass': 25,
    'run-fail': 29,
    'run-charge': 8,
    toast: 6,
    tick: 5,
    theme: 21,
  },
  duelist: {
    'run-pass': 27,
    'run-fail': 29,
    'run-charge': 8,
    toast: 6,
    tick: 5,
    theme: 20,
  },
}

/** Every colour a particle can carry: its fill/stroke, plus lettering's outline or glow. */
function coloursOf(particles: Particle[]): string[] {
  return particles.flatMap((particle) =>
    [particle.colour, particle.outline, particle.glow].filter(
      (value): value is string => value !== undefined,
    ),
  )
}

function setWorld(world: World) {
  document.documentElement.classList.toggle('dark', world === 'duelist')
}

describe('sakuga effect kinds', () => {
  beforeEach(() => {
    document.documentElement.classList.remove('dark')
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
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.documentElement.classList.remove('dark')
  })

  it.each(WORLDS)('fx-power-up in %s gathers onto the target, then bursts 300 ms later with two rings', (world) => {
    setWorld(world)
    const particles = spawn('fx-power-up', world, 100, 100)
    const gather = particles.filter((p) => p.age === 0)
    const delayed = particles.filter((p) => p.age < 0)

    expect(gather).toHaveLength(14)
    // A gatherer lands exactly on the target at the end of its life.
    for (const p of gather) {
      expect(p.x0 + p.vx * p.life).toBeCloseTo(100, 5)
      expect(p.y0 + p.vy * p.life).toBeCloseTo(100, 5)
    }
    expect(delayed.filter((p) => p.shape === 'ring').map((p) => p.age)).toEqual([-300, -360])
    expect(delayed.filter((p) => p.shape === (world === 'wanderer' ? 'stroke' : 'shard'))).toHaveLength(16)
    expect(delayed.some((p) => p.shape === 'scan')).toBe(world === 'duelist')
  })

  it.each(WORLDS)('fx-power-up scaled up in %s keeps two rings and its gatherers still land on the target', (world) => {
    setWorld(world)
    for (const level of ['bold', 'anime'] as const) {
      const particles = spawnScaled('fx-power-up', world, 100, 100, level, 1)
      expect(particles.filter((p) => p.shape === 'ring')).toHaveLength(2)
      const gather = particles.filter((p) => p.age === 0)
      expect(gather.length).toBeGreaterThanOrEqual(14)
      for (const p of gather) {
        expect(p.x0 + p.vx * p.life).toBeCloseTo(100, 5)
        expect(p.y0 + p.vy * p.life).toBeCloseTo(100, 5)
      }
    }
  })

  it.each(PAIRS)('%s in %s spawns at most 30 particles, each living at most 400 ms', (kind, world) => {
    setWorld(world)
    const particles = spawn(kind, world, 100, 100)

    expect(particles.length).toBe(PARTICLE_COUNTS[world][kind])
    expect(particles.length).toBeLessThanOrEqual(30)
    for (const particle of particles) expect(particle.life).toBeLessThanOrEqual(400)
  })

  it.each(PAIRS)("%s in %s draws only its own world's tokens", (kind, world) => {
    setWorld(world)
    const particles = spawn(kind, world, 100, 100)
    const own = Object.values(TOKENS[world])
    const other = Object.values(TOKENS[world === 'wanderer' ? 'duelist' : 'wanderer'])
    const colours = coloursOf(particles)

    expect(particles).toHaveLength(PARTICLE_COUNTS[world][kind])
    expect(colours.length).toBeGreaterThan(0)
    for (const colour of colours) {
      expect(own).toContain(colour)
      expect(other).not.toContain(colour)
    }
  })

  it.each([
    ['run-pass', 'ズバッ!'],
    ['run-fail', 'ガシャン!'],
    ['theme', 'シュン!'],
  ] as const)('%s letters %s in both worlds, once', (kind, sound) => {
    for (const world of WORLDS) {
      setWorld(world)
      const texts = spawn(kind, world, 100, 100).filter((particle) => particle.shape === 'text')

      expect(texts).toHaveLength(1)
      expect(texts[0].text).toBe(sound)
    }
  })

  it('run-fail draws in the danger token', () => {
    setWorld('wanderer')
    const wanderer = spawn('run-fail', 'wanderer', 100, 100)
    const wandererStrokes = wanderer.filter((particle) => particle.shape === 'stroke')
    const wandererPuffs = wanderer.filter((particle) => particle.shape === 'puff')

    expect(wandererStrokes).toHaveLength(16)
    for (const stroke of wandererStrokes) {
      expect(stroke.colour).toBe(TOKENS.wanderer['--destructive'])
    }
    expect(wandererPuffs).toHaveLength(12)
    for (const puff of wandererPuffs) {
      expect(puff.colour).toBe(TOKENS.wanderer['--w-dune-near'])
    }

    setWorld('duelist')
    const duelist = spawn('run-fail', 'duelist', 100, 100)
    const duelistShards = duelist.filter((particle) => particle.shape === 'shard')

    expect(duelistShards).toHaveLength(24)
    for (const shard of duelistShards) {
      expect(shard.colour).toBe(TOKENS.duelist['--destructive'])
    }
    expect(duelist.filter((particle) => particle.shape === 'scan').length).toBeGreaterThan(0)
  })

  it.each(WORLDS)('run-charge in %s gathers on the target and letters nothing', (world) => {
    setWorld(world)
    const particles = spawn('run-charge', world, 100, 100)

    expect(particles).toHaveLength(8)
    expect(particles.filter((particle) => particle.shape === 'text')).toHaveLength(0)
    for (const particle of particles) {
      const startDistance = Math.hypot(particle.x0 - 100, particle.y0 - 100)
      const endDistance = Math.hypot(
        particle.x0 + particle.vx * particle.life - 100,
        particle.y0 + particle.vy * particle.life - 100,
      )

      expect(startDistance).toBeGreaterThanOrEqual(24)
      expect(endDistance).toBeLessThanOrEqual(2)
    }
  })

  it('toast lands sideways and letters nothing', () => {
    setWorld('wanderer')
    const wanderer = spawn('toast', 'wanderer', 100, 100)
    const puffs = wanderer.filter((particle) => particle.shape === 'puff')

    expect(wanderer).toHaveLength(6)
    expect(puffs).toHaveLength(6)
    for (const puff of puffs) {
      expect(puff.colour).toBe(TOKENS.wanderer['--w-dune-near'])
      expect(Math.abs(puff.vx)).toBeGreaterThan(Math.abs(puff.vy))
      expect(puff.life).toBe(320)
      expect(puff.y0).toBe(116)
    }

    setWorld('duelist')
    const duelist = spawn('toast', 'duelist', 100, 100)
    const scans = duelist.filter((particle) => particle.shape === 'scan')

    expect(scans).toHaveLength(2)
    expect(scans.map((scan) => scan.y0).sort((a, b) => a - b)).toEqual([80, 120])
    for (const scan of scans) {
      expect(scan.size).toBe(90)
      expect(scan.life).toBe(160)
    }
    expect(duelist.filter((particle) => particle.shape === 'spark')).toHaveLength(4)
    expect(duelist.filter((particle) => particle.shape === 'text')).toHaveLength(0)
  })

  it.each(WORLDS)('tick in %s is tiny and letters nothing', (world) => {
    setWorld(world)
    const particles = spawn('tick', world, 100, 100)

    expect(particles.length).toBeGreaterThan(0)
    expect(particles.length).toBeLessThanOrEqual(6)
    expect(particles.filter((particle) => particle.shape === 'text')).toHaveLength(0)
    for (const particle of particles) expect(particle.size).toBeLessThanOrEqual(6)
  })

  it('theme sweeps scan lines in Duelist and puffs dust in Wanderer', () => {
    setWorld('duelist')
    const duelist = spawn('theme', 'duelist', 100, 100)
    const scans = duelist.filter((particle) => particle.shape === 'scan')

    expect(scans).toHaveLength(3)
    expect(scans.map((scan) => scan.y0).sort((a, b) => a - b)).toEqual([76, 100, 124])
    for (const scan of scans) {
      expect(scan.size).toBe(220)
      expect(scan.life).toBe(200)
    }

    setWorld('wanderer')
    const wanderer = spawn('theme', 'wanderer', 100, 100)
    const puffs = wanderer.filter((particle) => particle.shape === 'puff')

    expect(puffs).toHaveLength(12)
    for (const puff of puffs) expect(puff.colour).toBe(TOKENS.wanderer['--w-line'])
  })

  it.each(WORLDS)('send and save letter nothing in %s', (world) => {
    setWorld(world)
    for (const kind of ['send-ok', 'send-fail', 'save'] as const) {
      expect(spawn(kind, world, 100, 100).filter((particle) => particle.shape === 'text')).toHaveLength(0)
    }
  })

  it.each([
    ['send-ok', 'send-fail'],
    ['run-pass', 'run-fail'],
  ] as const)('%s is lighter than %s in both worlds', (pass, fail) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    for (const world of WORLDS) {
      setWorld(world)
      const burst = world === 'wanderer' ? 'stroke' : 'shard'
      const meanSize = (particles: Particle[]) => {
        const sized = particles.filter((particle) => particle.shape === burst)
        return sized.reduce((sum, particle) => sum + particle.size, 0) / sized.length
      }
      const light = spawn(pass, world, 100, 100).filter((particle) => particle.shape !== 'text')
      const heavy = spawn(fail, world, 100, 100).filter((particle) => particle.shape !== 'text')

      expect(heavy.length).toBeGreaterThan(light.length)
      expect(meanSize(heavy)).toBeGreaterThan(meanSize(light))
    }
  })

  it('letters above the target, or below it when the target sits at the top of the window', () => {
    vi.stubGlobal('innerWidth', 1000)
    for (const world of WORLDS) {
      setWorld(world)
      const above = spawn('run-pass', world, 300, 200).find((particle) => particle.shape === 'text')
      const below = spawn('theme', world, 300, 20).find((particle) => particle.shape === 'text')

      expect(above?.x0).toBe(308)
      expect(above?.y0).toBe(170)
      expect(below?.y0).toBe(68)
    }
  })

  it('keeps the lettering inside the window at either side', () => {
    vi.stubGlobal('innerWidth', 1000)
    for (const world of WORLDS) {
      setWorld(world)
      const right = spawn('theme', world, 990, 200).find((particle) => particle.shape === 'text')
      const left = spawn('run-fail', world, 4, 200).find((particle) => particle.shape === 'text')

      expect(right?.x0).toBe(928)
      expect(left?.x0).toBe(72)
    }
  })
})
