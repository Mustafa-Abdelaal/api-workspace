import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boostActions, boostParticles, resetBoost } from './boost'
import { EFFECTS, boostOf, type EffectKind, type Level } from './registry'
import type { Shape, World } from './kinds'

const NINE: EffectKind[] = [
  'send-ok', 'send-fail', 'save', 'run-charge', 'run-pass', 'run-fail', 'toast', 'tick', 'theme',
]
const SIZE = { w: 120, h: 32 }

function shapes(kind: EffectKind, level: Level, world: World = 'wanderer', size: typeof SIZE | null = SIZE): Shape[] {
  return boostParticles(kind, world, 200, 100, size ?? undefined, level, 1).map((p) => p.shape)
}

describe('boost data and shapes', () => {
  beforeEach(() => {
    resetBoost()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(NINE)('adds nothing to %s at Subtle: it is the identity', (kind) => {
    for (const world of ['wanderer', 'duelist'] as const) {
      expect(boostParticles(kind, world, 200, 100, SIZE, 'subtle', 1)).toEqual([])
      expect(boostActions(kind, world, 'subtle', 1)).toEqual({})
    }
  })

  it('gives rings and frames from Bold, but no speed lines or flashes yet', () => {
    expect(shapes('send-ok', 'bold')).toEqual(['ring', 'frame'])
    expect(shapes('run-charge', 'bold')).toEqual(['brackets'])
    expect(shapes('toast', 'bold')).toEqual(['frame'])
  })

  it('adds speed lines, a flash and lettering at Go crazy', () => {
    const list = boostParticles('send-ok', 'wanderer', 200, 100, SIZE, 'crazy', 1)
    const kinds = list.map((p) => p.shape)
    expect(kinds).toContain('speedline')
    expect(kinds).toContain('flash')
    expect(list.find((p) => p.shape === 'text')?.text).toBe('シュッ!')
    expect(list.filter((p) => p.shape === 'speedline')).toHaveLength(16)
    expect(shapes('send-ok', 'bold')).not.toContain('speedline')
  })

  it('leaves frames and brackets out for a bare point with no size', () => {
    expect(shapes('send-ok', 'bold', 'wanderer', null)).toEqual(['ring'])
  })

  it('draws the Wanderer ink splash and the Duelist shard burst on a failure at Go crazy', () => {
    expect(shapes('send-fail', 'crazy', 'wanderer')).toContain('puff')
    expect(shapes('send-fail', 'crazy', 'duelist')).toContain('shard')
    expect(shapes('send-ok', 'crazy', 'wanderer')).not.toContain('puff')
  })

  it('shakes the screen from Bold on failures, scaled by the level and the Tune strength', () => {
    expect(boostActions('send-fail', 'wanderer', 'bold', 1).shakeAmp).toBe(6)
    expect(boostActions('send-fail', 'wanderer', 'crazy', 1).shakeAmp).toBe(12)
    expect(boostActions('run-fail', 'wanderer', 'anime', 0.5).shakeAmp).toBe(8)
    expect(boostActions('send-ok', 'wanderer', 'anime', 1).shakeAmp).toBeUndefined()
  })

  it('adds the impact frame at Go crazy and the chromatic split in the Duelist world only', () => {
    expect(boostActions('send-fail', 'duelist', 'bold', 1)).toEqual({ shakeAmp: 6 })
    expect(boostActions('send-fail', 'duelist', 'crazy', 1)).toEqual({ shakeAmp: 12, impact: true, chroma: true })
    expect(boostActions('send-fail', 'wanderer', 'crazy', 1)).toEqual({ shakeAmp: 12, impact: true })
  })

  it.each([
    ['run-pass', '勝利', 'VICTORY', 520],
    ['run-fail', '敗北', 'DEFEAT', 600],
    ['theme', '新世界', 'A NEW WORLD', undefined],
    ['fx-power-up', '覚醒', 'AWAKENING', undefined],
  ] as const)('%s opens with the %s / %s title card at Anime opening only', (kind, kanji, sub, freeze) => {
    resetBoost()
    expect(shapes(kind, 'crazy')).not.toContain('title')
    resetBoost()
    const title = boostParticles(kind, 'wanderer', 200, 100, SIZE, 'anime', 1).find((p) => p.shape === 'title')
    expect(title).toMatchObject({ text: kanji, sub, life: 1100 })
    expect(boostActions(kind, 'wanderer', 'crazy', 1).freeze).toBeUndefined()
    expect(boostActions(kind, 'wanderer', 'anime', 1).freeze).toBe(freeze)
  })

  it('draws full-frame art at Anime opening on the big moments and not on a send', () => {
    expect(shapes('run-pass', 'anime')).toEqual(expect.arrayContaining(['slash', 'speedline', 'flash']))
    expect(shapes('run-pass', 'crazy')).not.toContain('slash')
    expect(shapes('send-ok', 'anime')).not.toContain('slash')
  })

  it.each(['wanderer', 'duelist'] as const)('keeps every full-window flash at or under 150 ms in %s (WCAG 2.3.1)', (world) => {
    for (const kind of Object.keys(EFFECTS) as EffectKind[]) {
      for (const level of ['bold', 'crazy', 'anime'] as const) {
        resetBoost()
        const flashes = boostParticles(kind, world, 200, 100, SIZE, level, 1).filter((p) => p.shape === 'flash')
        for (const flash of flashes) expect(flash.life).toBeLessThanOrEqual(150)
      }
    }
    resetBoost()
    expect(shapes('run-pass', 'anime', world)).toContain('flash')
  })

  it.each(['wanderer', 'duelist'] as const)('lands the power-up extras with its burst, 300 ms in, in %s', (world) => {
    const bold = boostParticles('fx-power-up', world, 200, 100, SIZE, 'bold', 1)
    expect(bold.map((p) => p.shape)).toEqual(expect.arrayContaining(['flash', 'text']))
    for (const extra of bold) expect(extra.age).toBe(-300)
    expect(boostActions('fx-power-up', world, 'crazy', 1)).toMatchObject({ impact: true, delay: 300 })
    // The art and the title card at Anime opening still start at once.
    resetBoost()
    const anime = boostParticles('fx-power-up', world, 200, 100, SIZE, 'anime', 1)
    expect(anime.find((p) => p.shape === 'title')?.age).toBe(0)
    expect(anime.filter((p) => p.shape === 'slash').every((p) => p.age === 0)).toBe(true)
  })

  it('draws the Duelist art with glitch bars and a window-wide ring', () => {
    const list = shapes('theme', 'anime', 'duelist')
    expect(list.filter((s) => s === 'bar')).toHaveLength(18)
    expect(list).toContain('ring')
  })

  it('opens at most one title card per 1500 ms', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    const first = shapes('run-pass', 'anime')
    clock.mockReturnValue(10_800)
    const second = shapes('run-fail', 'anime')
    clock.mockReturnValue(11_500)
    const third = shapes('run-fail', 'anime')

    expect(first).toContain('title')
    expect(second).not.toContain('title')
    expect(third).toContain('title')
  })

  it('every effect boost level names a real level and each title has two parts', () => {
    for (const kind of Object.keys(EFFECTS) as EffectKind[]) {
      // A boost that depends on the moment (response-slam's status) is read at each status class.
      for (const status of [200, 301, 404, 500]) {
        const boost = boostOf(kind, { status })
        for (const [key, value] of Object.entries(boost)) {
          if (value !== undefined && ['ring', 'frame', 'brackets', 'speed', 'flash', 'splash', 'impact', 'chroma', 'shake', 'letter'].includes(key)) {
            expect(['bold', 'crazy', 'anime']).toContain(value)
          }
        }
        if (boost.title) expect(boost.title).toHaveLength(2)
      }
    }
  })

  it('response-slam weights its extras and colour by the status', () => {
    expect(boostOf('response-slam', { status: 200 }).colour).toBeUndefined()
    expect(boostOf('response-slam', { status: 301 }).colour).toBe('#3b82f6')
    expect(boostOf('response-slam', { status: 404 })).toMatchObject({ colour: '#eab308', shake: 'bold', text: '404' })
    expect(boostOf('response-slam', { status: 404 }).impact).toBeUndefined()
    expect(boostOf('response-slam', { status: 500 })).toMatchObject({ danger: true, shake: 'bold', impact: 'crazy', chroma: 'crazy' })
    expect(boostActions('response-slam', 'wanderer', 'crazy', 1, { status: 200 }).shakeAmp).toBeUndefined()
    expect(boostActions('response-slam', 'wanderer', 'crazy', 1, { status: 500 }).shakeAmp).toBe(12)
  })
})
