import { describe, expect, it } from 'vitest'
import { WORKSPACE_KINDS, isWorkspaceKind, workspaceSpawn, type WorkspaceKind } from './workspace'
import type { World } from '../kinds'
import type { Level } from '../registry'

const WORLDS: World[] = ['wanderer', 'duelist']
const LEVELS: Level[] = ['bold', 'crazy', 'anime']
const SIZE = { w: 200, h: 120 }

function rowAt(top: number): Element {
  const row = document.createElement('button')
  row.getBoundingClientRect = () => new DOMRect(10, top, 300, 24)
  return row
}

function spawn(kind: WorkspaceKind, world: World, level: Level, options = {}, strength = 1) {
  return workspaceSpawn(kind, 300, 200, { world, level, strength, size: SIZE, options })
}

describe('tab and search effect art', () => {
  it('knows its eight ids and no others', () => {
    expect(WORKSPACE_KINDS).toHaveLength(8)
    expect(isWorkspaceKind('tab-close')).toBe(true)
    expect(isWorkspaceKind('send-ok')).toBe(false)
  })

  it.each(WORKSPACE_KINDS.flatMap((kind) => WORLDS.flatMap((world) => LEVELS.map((level) => [kind, world, level] as const))))(
    '%s draws something in %s at %s, with finite numbers',
    (kind, world, level) => {
      const options = { rows: [rowAt(100), rowAt(130)] }
      const particles = spawn(kind, world, level, options)
      expect(particles.length).toBeGreaterThan(0)
      for (const p of particles) {
        for (const value of [p.x0, p.y0, p.vx, p.vy, p.life, p.size]) expect(Number.isFinite(value)).toBe(true)
        expect(p.life).toBeGreaterThan(0)
      }
    },
  )

  it('tab-switch swipes from the old tab to the new one', () => {
    const from = document.createElement('div')
    from.getBoundingClientRect = () => new DOMRect(40, 0, 100, 30)
    const swipe = spawn('tab-switch', 'duelist', 'bold', { from }).find((p) => p.shape === 'slash')
    expect(swipe?.x0).toBe(90)
  })

  it('tab-close crosses the tab out (Wanderer) or shatters it (Duelist)', () => {
    expect(spawn('tab-close', 'wanderer', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(2)
    expect(spawn('tab-close', 'duelist', 'bold').filter((p) => p.shape === 'shard').length).toBeGreaterThan(5)
  })

  it('search-results marks each row one after another, at most seven rows', () => {
    const rows = Array.from({ length: 12 }, (_, i) => rowAt(i * 30))
    const marks = spawn('search-results', 'wanderer', 'bold', { rows }).filter((p) => p.shape === 'slash')
    expect(marks).toHaveLength(7)
    const delays = marks.map((p) => -p.age)
    expect(delays).toEqual([...delays].sort((a, b) => a - b))
    expect(new Set(delays).size).toBe(7)
    expect(spawn('search-results', 'duelist', 'bold', { rows: [] })).toHaveLength(0)
  })

  it('search-move slashes from the old row to the new one', () => {
    const slash = spawn('search-move', 'wanderer', 'bold', { from: rowAt(40) }).find((p) => p.shape === 'slash')
    expect(slash?.y0).toBe(52)
    expect(slash?.y1).toBe(200)
  })

  it('draws nothing more at a quieter strength than at full', () => {
    expect(spawn('search-choose', 'wanderer', 'bold', {}, 0.2).length).toBeLessThanOrEqual(spawn('search-choose', 'wanderer', 'bold').length)
  })
})
