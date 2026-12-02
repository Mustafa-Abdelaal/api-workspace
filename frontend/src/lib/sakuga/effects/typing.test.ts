import { describe, expect, it } from 'vitest'
import { TYPING_KINDS, isTypingKind, typingSpawn, type TypingKind } from './typing'
import type { World } from '../kinds'
import { EFFECTS, type Level } from '../registry'
import { gainFor } from '../sound'

const WORLDS: World[] = ['wanderer', 'duelist']
const LEVELS: Level[] = ['bold', 'crazy', 'anime']
const SIZE = { w: 200, h: 28 }

function spawn(kind: TypingKind, world: World, level: Level, options = {}, strength = 1, size: typeof SIZE | undefined = SIZE) {
  return typingSpawn(kind, 300, 200, { world, level, strength, size, options })
}

describe('typing, focus, variable and copy effect art', () => {
  it('knows its six ids and no others', () => {
    expect(TYPING_KINDS).toHaveLength(6)
    expect(isTypingKind('type-key')).toBe(true)
    expect(isTypingKind('copy-pop')).toBe(true)
    expect(isTypingKind('search-key')).toBe(false)
  })

  it.each(TYPING_KINDS.flatMap((kind) => WORLDS.flatMap((world) => LEVELS.map((level) => [kind, world, level] as const))))(
    '%s draws something in %s at %s, with finite numbers',
    (kind, world, level) => {
      const particles = spawn(kind, world, level, { char: 'a', caret: { x: 280, y: 200 } })
      expect(particles.length).toBeGreaterThan(0)
      for (const p of particles) {
        for (const value of [p.x0, p.y0, p.vx, p.vy, p.life, p.size]) expect(Number.isFinite(value)).toBe(true)
        expect(p.life).toBeGreaterThan(0)
      }
    },
  )

  it('type-key floats the typed character up off the caret, from Bold', () => {
    for (const world of WORLDS) {
      const glyph = spawn('type-key', world, 'bold', { char: 'q' }, 1, undefined).find((p) => p.shape === 'text')
      expect(glyph?.text).toBe('q')
      expect(glyph?.vy).toBeLessThan(0)
      expect(glyph?.y0).toBeLessThan(200)
    }
  })

  it('type-key draws no glyph without a character, and no ring until Go crazy', () => {
    expect(spawn('type-key', 'duelist', 'bold', {}, 1, undefined).some((p) => p.shape === 'text')).toBe(false)
    expect(spawn('type-key', 'duelist', 'bold', { char: 'a' }, 1, undefined).some((p) => p.shape === 'ring')).toBe(false)
    expect(spawn('type-key', 'duelist', 'crazy', { char: 'a' }, 1, undefined).some((p) => p.shape === 'ring')).toBe(true)
  })

  it('type-enter runs a slash under the input and fires its ring at the caret', () => {
    const particles = spawn('type-enter', 'wanderer', 'bold', { caret: { x: 250, y: 200 } })
    const slash = particles.find((p) => p.shape === 'slash')
    expect(slash?.y0).toBe(200 + SIZE.h / 2 - 1)
    expect(particles.find((p) => p.shape === 'ring')?.x0).toBe(250)
  })

  it('focus-ignite underlines the field, and Duelist closes brackets on it', () => {
    expect(spawn('focus-ignite', 'wanderer', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(1)
    expect(spawn('focus-ignite', 'wanderer', 'bold').some((p) => p.shape === 'brackets')).toBe(false)
    expect(spawn('focus-ignite', 'duelist', 'bold').some((p) => p.shape === 'brackets')).toBe(true)
  })

  it('var-resolve brushes a check mark of two strokes', () => {
    expect(spawn('var-resolve', 'wanderer', 'bold', {}, 1, undefined).filter((p) => p.shape === 'slash')).toHaveLength(2)
    expect(spawn('var-resolve', 'duelist', 'bold', {}, 1, undefined).some((p) => p.shape === 'brackets')).toBe(true)
  })

  it('var-missing is amber: a scribbled underline (Wanderer) or a warning triangle (Duelist), with a "!"', () => {
    const wanderer = spawn('var-missing', 'wanderer', 'bold', {}, 1, undefined)
    const duelist = spawn('var-missing', 'duelist', 'bold', {}, 1, undefined)
    expect(wanderer.filter((p) => p.shape === 'slash')).toHaveLength(4)
    expect(duelist.filter((p) => p.shape === 'slash')).toHaveLength(3)
    for (const particles of [wanderer, duelist]) {
      expect(particles.find((p) => p.shape === 'text')?.text).toBe('!')
      expect(particles.every((p) => p.shape === 'bar' || p.colour === '#eab308')).toBe(true)
    }
  })

  it('copy-pop is a small ring with a few bits floating up', () => {
    const particles = spawn('copy-pop', 'duelist', 'bold', {}, 1, undefined)
    expect(particles.filter((p) => p.shape === 'ring')).toHaveLength(1)
    expect(particles.filter((p) => p.shape === 'spark').every((p) => p.gravity < 0)).toBe(true)
  })

  it('the typing sound is on by default, the typing visual is not, and the sound is as loud at every level', () => {
    expect(EFFECTS['type-key']).toMatchObject({ soundDefault: true, effectDefault: false })
    for (const level of ['bold', 'crazy', 'anime'] as const) expect(gainFor('type-key', level)).toBe(1)
  })

  it('draws nothing more at a quieter strength than at full', () => {
    expect(spawn('copy-pop', 'wanderer', 'bold', {}, 0.2).length).toBeLessThanOrEqual(spawn('copy-pop', 'wanderer', 'bold').length)
  })
})
