import { describe, expect, it } from 'vitest'
import { WORKSPACE_KINDS, isWorkspaceKind, workspaceSpawn, type WorkspaceKind } from './workspace'
import type { World } from '../kinds'
import { EFFECTS, type Level } from '../registry'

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

describe('tab, search and sidebar effect art', () => {
  it('knows its seventeen ids and no others', () => {
    expect(WORKSPACE_KINDS).toHaveLength(17)
    expect(isWorkspaceKind('tab-close')).toBe(true)
    expect(isWorkspaceKind('row-drop')).toBe(true)
    expect(isWorkspaceKind('import-row')).toBe(true)
    expect(isWorkspaceKind('send-ok')).toBe(false)
    // scroll-bump is the request effects' (the response body's), shared by the sidebar tree.
    expect(isWorkspaceKind('scroll-bump')).toBe(false)
  })

  it('import-row is a silent, constant, bold effect with a 90 ms gap and a pop-in', () => {
    expect(EFFECTS['import-row']).toMatchObject({
      minLevel: 'bold',
      frequency: 'constant',
      soundDefault: false,
      minGap: 90,
      pop: 'pop-in',
    })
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

  it('folder-toggle sweeps the row left to right on open and right to left on close', () => {
    const open = spawn('folder-toggle', 'wanderer', 'bold', { open: true }).find((p) => p.shape === 'slash')
    const close = spawn('folder-toggle', 'wanderer', 'bold', { open: false }).find((p) => p.shape === 'slash')
    expect(open?.x0).toBeLessThan(open?.x1 ?? 0)
    expect(close?.x0).toBeGreaterThan(close?.x1 ?? 0)
    expect(spawn('folder-toggle', 'duelist', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(2)
  })

  it('endpoint-select closes four corner marks on the row', () => {
    const marks = spawn('endpoint-select', 'duelist', 'bold').filter((p) => p.shape === 'brackets')
    expect(marks).toHaveLength(1)
    expect(marks[0]).toMatchObject({ w: SIZE.w, h: SIZE.h })
  })

  it('tree-hover is one dash or one scan segment, and a small ring only from Go crazy', () => {
    expect(spawn('tree-hover', 'wanderer', 'bold').filter((p) => p.shape === 'ring')).toHaveLength(0)
    expect(spawn('tree-hover', 'wanderer', 'crazy').filter((p) => p.shape === 'ring')).toHaveLength(1)
    expect(spawn('tree-hover', 'duelist', 'bold').some((p) => p.shape === 'scan')).toBe(true)
    expect(spawn('tree-hover', 'wanderer', 'bold').length).toBeLessThanOrEqual(2)
  })

  it('delete tears the row across (Wanderer) or shatters it into falling shards (Duelist)', () => {
    expect(spawn('delete', 'wanderer', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(2)
    const shards = spawn('delete', 'duelist', 'bold').filter((p) => p.shape === 'shard')
    expect(shards.length).toBeGreaterThan(10)
    expect(shards.every((p) => p.gravity > 0)).toBe(true)
  })

  it('undo converges back onto the row, then settles', () => {
    const particles = spawn('undo', 'duelist', 'bold')
    expect(particles.filter((p) => p.shape === 'shard').length).toBeGreaterThan(8)
    // The frame and the last burst start late, so the rewind reads first.
    expect(particles.some((p) => p.shape === 'frame' && p.age < 0)).toBe(true)
    expect(particles.some((p) => p.age <= -300)).toBe(true)
  })

  it('rename underlines the name', () => {
    const underline = spawn('rename', 'wanderer', 'bold').find((p) => p.shape === 'slash')
    expect(underline?.y0).toBe(261)
    expect(underline?.y1).toBe(261)
  })

  it('row-pickup and row-drop draw per world', () => {
    expect(spawn('row-pickup', 'duelist', 'bold').some((p) => p.shape === 'brackets')).toBe(true)
    expect(spawn('row-pickup', 'wanderer', 'bold').some((p) => p.shape === 'brackets')).toBe(false)
    expect(spawn('row-drop', 'wanderer', 'bold').some((p) => p.shape === 'ring')).toBe(true)
    expect(spawn('row-drop', 'duelist', 'bold').some((p) => p.shape === 'scan')).toBe(true)
  })
})
