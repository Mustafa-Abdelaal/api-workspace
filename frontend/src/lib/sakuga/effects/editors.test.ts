import { describe, expect, it } from 'vitest'
import { EDITOR_KINDS, editorSpawn, isEditorKind, type EditorKind } from './editors'
import { EFFECTS, boostOf, type Level } from '../registry'
import type { World } from '../kinds'

const WORLDS: World[] = ['wanderer', 'duelist']
const LEVELS: Level[] = ['bold', 'crazy', 'anime']
const SIZE = { w: 200, h: 28 }

function spawn(kind: EditorKind, world: World, level: Level, options = {}, strength = 1) {
  return editorSpawn(kind, 300, 200, { world, level, strength, size: SIZE, options })
}

describe('request editor and control effect art', () => {
  it('knows its five ids and no others', () => {
    expect(EDITOR_KINDS).toHaveLength(5)
    expect(isEditorKind('row-add')).toBe(true)
    // subtab-switch is a request effect and tick one of the shipped nine.
    expect(isEditorKind('subtab-switch')).toBe(false)
    expect(isEditorKind('tick')).toBe(false)
  })

  it.each(EDITOR_KINDS.flatMap((kind) => WORLDS.flatMap((world) => LEVELS.map((level) => [kind, world, level] as const))))(
    '%s draws something in %s at %s, with finite numbers',
    (kind, world, level) => {
      const particles = spawn(kind, world, level, { colour: '#22c55e', name: 'POST' })
      expect(particles.length).toBeGreaterThan(0)
      for (const p of particles) {
        for (const value of [p.x0, p.y0, p.vx, p.vy, p.life, p.size]) expect(Number.isFinite(value)).toBe(true)
        expect(p.life).toBeGreaterThan(0)
      }
    },
  )

  it('method-change bursts in the colour it is given, and falls back to the accent', () => {
    const green = spawn('method-change', 'duelist', 'bold', { colour: '#22c55e' })
    expect(green.filter((p) => p.shape === 'shard').every((p) => p.colour === '#22c55e')).toBe(true)
    expect(green.some((p) => p.shape === 'frame' && p.colour === '#22c55e')).toBe(true)
    expect(spawn('method-change', 'duelist', 'bold').every((p) => p.colour !== '#22c55e')).toBe(true)
  })

  it('method-change level extras take the colour and letter the verb from Go crazy', () => {
    expect(boostOf('method-change', { colour: '#ef4444', name: 'DELETE' })).toMatchObject({ colour: '#ef4444', letter: 'crazy', text: 'DELETE!' })
    expect(boostOf('method-change', {}).text).toBeUndefined()
  })

  it('row-remove strikes the row in the danger colour (Wanderer) or shatters it into shards (Duelist)', () => {
    expect(spawn('row-remove', 'wanderer', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(1)
    expect(spawn('row-remove', 'duelist', 'bold').filter((p) => p.shape === 'shard').length).toBeGreaterThan(8)
  })

  it('untick pulls bits in: every gatherer ends on the box centre', () => {
    const gatherers = spawn('untick', 'wanderer', 'bold').filter((p) => p.shape === 'stroke')
    expect(gatherers.length).toBeGreaterThan(0)
    for (const p of gatherers) {
      expect(p.x0 + p.vx * p.life).toBeCloseTo(300, 3)
      expect(p.y0 + p.vy * p.life).toBeCloseTo(200, 3)
    }
  })

  it('row-add pops the row in and token-refresh is off until Tune it ticks it', () => {
    expect(EFFECTS['row-add'].pop).toBe('pop-in')
    expect(EFFECTS['token-refresh'].effectDefault).toBe(false)
    expect(spawn('row-add', 'duelist', 'bold').some((p) => p.shape === 'brackets')).toBe(true)
  })
})
