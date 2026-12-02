import { describe, expect, it } from 'vitest'
import { CHROME_KINDS, chromeSpawn, isChromeKind, type ChromeKind } from './chrome'
import { EFFECTS, boostOf, type Level } from '../registry'
import type { World } from '../kinds'

const WORLDS: World[] = ['wanderer', 'duelist']
const LEVELS: Level[] = ['bold', 'crazy', 'anime']
const SIZE = { w: 300, h: 200 }

function spawn(kind: ChromeKind, world: World, level: Level, options = {}, strength = 1, size: { w: number; h: number } | undefined = SIZE) {
  return chromeSpawn(kind, 300, 200, { world, level, strength, size, options })
}

function rect(left: number, top: number, width: number, height: number) {
  return { getBoundingClientRect: () => ({ left, top, right: left + width, bottom: top + height, width, height }) } as unknown as Element
}

describe('chrome effect art', () => {
  it('knows its twelve ids and no others', () => {
    expect(CHROME_KINDS).toHaveLength(12)
    expect(isChromeKind('dialog-open')).toBe(true)
    expect(isChromeKind('first-welcome')).toBe(true)
    expect(isChromeKind('tab-open')).toBe(false)
  })

  it.each(CHROME_KINDS.flatMap((kind) => WORLDS.flatMap((world) => LEVELS.map((level) => [kind, world, level] as const))))(
    '%s draws something in %s at %s, with finite numbers',
    (kind, world, level) => {
      const particles = spawn(kind, world, level, { open: true, menu: rect(250, 220, 200, 160), bar: rect(0, 0, 1000, 36), colour: '#22c55e', prod: true, rows: [rect(10, 100, 200, 28), rect(10, 130, 200, 28)] })
      expect(particles.length).toBeGreaterThan(0)
      for (const p of particles) {
        for (const value of [p.x0, p.y0, p.vx, p.vy, p.life, p.size]) expect(Number.isFinite(value)).toBe(true)
        expect(p.life).toBeGreaterThan(0)
      }
    },
  )

  it('menu-toggle sweeps the menu when it opens and still plays without the menu to sweep', () => {
    const menu = rect(250, 220, 200, 160)
    expect(spawn('menu-toggle', 'wanderer', 'bold', { open: true, menu }).some((p) => p.shape === 'slash')).toBe(true)
    expect(spawn('menu-toggle', 'duelist', 'bold', { open: true, menu }).filter((p) => p.shape === 'scan')).toHaveLength(4)
    expect(spawn('menu-toggle', 'duelist', 'bold', { open: true }).length).toBeGreaterThan(0)
  })

  it('menu-toggle closing pulls bits in: every gatherer ends on the trigger', () => {
    const gatherers = spawn('menu-toggle', 'wanderer', 'bold', { open: false }).filter((p) => p.shape === 'stroke')
    expect(gatherers.length).toBeGreaterThan(0)
    for (const p of gatherers) {
      expect(p.x0 + p.vx * p.life).toBeCloseTo(300, 3)
      expect(p.y0 + p.vy * p.life).toBeCloseTo(200, 3)
    }
  })

  it('dialog-open draws a frame with corner dust (Wanderer) or brackets and a scan line (Duelist)', () => {
    const wanderer = spawn('dialog-open', 'wanderer', 'bold')
    expect(wanderer.filter((p) => p.shape === 'frame')).toHaveLength(1)
    expect(wanderer.filter((p) => p.shape === 'puff')).toHaveLength(4)
    const duelist = spawn('dialog-open', 'duelist', 'bold')
    expect(duelist.some((p) => p.shape === 'brackets')).toBe(true)
    expect(duelist.some((p) => p.shape === 'scan')).toBe(true)
  })

  it('dialog-close collapses the frame faster than it opened', () => {
    const open = spawn('dialog-open', 'duelist', 'bold')
    const closeFrame = spawn('dialog-close', 'duelist', 'bold').find((p) => p.shape === 'frame')
    const openBrackets = open.find((p) => p.shape === 'brackets')
    expect(closeFrame?.grow).toBeLessThan(0)
    expect(closeFrame?.life).toBeLessThanOrEqual((openBrackets?.life ?? 0) + 1)
  })

  it('env-switch sweeps the bar in the environment colour and is heavier and redder for production', () => {
    const bar = rect(0, 0, 1000, 36)
    const staging = spawn('env-switch', 'wanderer', 'bold', { colour: '#4ade80', bar }, 1, { w: 160, h: 24 })
    const band = staging.find((p) => p.shape === 'slash')
    expect(band?.colour).toBe('#4ade80')
    expect(band?.alpha).toBeCloseTo(0.55)
    const prod = spawn('env-switch', 'wanderer', 'bold', { colour: '#ef4444', bar, prod: true }, 1, { w: 160, h: 24 })
    expect(prod.find((p) => p.shape === 'slash')?.alpha).toBeCloseTo(0.9)
    expect(prod.filter((p) => p.shape === 'stroke').length).toBeGreaterThan(staging.filter((p) => p.shape === 'stroke').length)
  })

  it('env-switch adds red scan lines for production in the Duelist world only', () => {
    const bar = rect(0, 0, 1000, 36)
    const scans = (world: World, prod: boolean) =>
      spawn('env-switch', world, 'bold', { colour: '#ef4444', bar, prod }, 1, { w: 160, h: 24 }).filter((p) => p.shape === 'scan')
    expect(scans('duelist', true)).toHaveLength(4)
    expect(scans('duelist', false)).toHaveLength(0)
    expect(scans('wanderer', true)).toHaveLength(0)
  })

  it('sign-out draws two ink curtains with falling dust (Wanderer) or scan lines and glitch bars (Duelist)', () => {
    const wanderer = spawn('sign-out', 'wanderer', 'bold', {}, 1, undefined)
    expect(wanderer.filter((p) => p.shape === 'slash')).toHaveLength(2)
    expect(wanderer.some((p) => p.shape === 'puff' && p.y0 < 0)).toBe(true)
    const duelist = spawn('sign-out', 'duelist', 'bold', {}, 1, undefined)
    expect(duelist.filter((p) => p.shape === 'scan')).toHaveLength(6)
    expect(duelist.some((p) => p.shape === 'bar')).toBe(true)
  })

  it('sign-in parts two bands from the card', () => {
    const slashes = spawn('sign-in', 'wanderer', 'bold').filter((p) => p.shape === 'slash')
    expect(slashes).toHaveLength(2)
    expect(slashes.map((p) => p.x1).sort((a, b) => (a ?? 0) - (b ?? 0))[0]).toBeLessThan(0)
  })
})

describe('import, empty, welcome, sync and readiness art', () => {
  it('file-drop stamps a ring and flat dust (Wanderer) or snaps brackets with a scan line (Duelist)', () => {
    const wanderer = spawn('file-drop', 'wanderer', 'bold')
    expect(wanderer.some((p) => p.shape === 'ring')).toBe(true)
    expect(wanderer.filter((p) => p.shape === 'puff').length).toBeGreaterThan(0)
    const duelist = spawn('file-drop', 'duelist', 'bold')
    expect(duelist.some((p) => p.shape === 'brackets')).toBe(true)
    expect(duelist.some((p) => p.shape === 'scan')).toBe(true)
  })

  it('import-done draws a check of two strokes, a delayed ring and falling bits', () => {
    for (const world of WORLDS) {
      const particles = spawn('import-done', world, 'bold')
      expect(particles.filter((p) => p.shape === 'slash')).toHaveLength(2)
      expect(particles.find((p) => p.shape === 'ring')?.age).toBe(-80)
      expect(particles.some((p) => p.y0 < 0)).toBe(true)
    }
  })

  it('sync-push streams three packets in, converges bits and marks only the first five new rows', () => {
    const rows = Array.from({ length: 7 }, (_, i) => rect(10, 100 + i * 30, 200, 28))
    const wanderer = spawn('sync-push', 'wanderer', 'bold', { rows })
    expect(wanderer.filter((p) => p.shape === 'slash')).toHaveLength(3)
    expect(wanderer.filter((p) => p.shape === 'ring')).toHaveLength(1 + 5)
    const duelist = spawn('sync-push', 'duelist', 'bold', { rows })
    expect(duelist.filter((p) => p.shape === 'brackets')).toHaveLength(5)
    expect(spawn('sync-push', 'duelist', 'bold').filter((p) => p.shape === 'brackets')).toHaveLength(0)
  })

  it('readiness-change rises and takes the accent when the count improved, sinks and takes the danger red when it slipped', () => {
    const up = spawn('readiness-change', 'wanderer', 'bold', { dir: 'up' }).filter((p) => p.shape === 'stroke')
    const down = spawn('readiness-change', 'wanderer', 'bold', { dir: 'down' }).filter((p) => p.shape === 'stroke')
    expect(up.length).toBeGreaterThan(0)
    expect(up.every((p) => p.vy < 0 && p.gravity < 0)).toBe(true)
    expect(down.every((p) => p.vy > 0 && p.gravity > 0)).toBe(true)
    const colours = (dir: 'up' | 'down') => new Set(spawn('readiness-change', 'duelist', 'bold', { dir }).map((p) => p.colour))
    expect([...colours('up')].some((c) => colours('down').has(c))).toBe(false)
  })

  it('empty-appear is a ring with dust (Wanderer) or a scan line down the panel (Duelist), and nothing heavier', () => {
    const wanderer = spawn('empty-appear', 'wanderer', 'bold')
    expect(wanderer.filter((p) => p.shape === 'ring')).toHaveLength(1)
    expect(wanderer.filter((p) => p.shape === 'puff').length).toBeGreaterThan(0)
    const duelist = spawn('empty-appear', 'duelist', 'bold')
    expect(duelist.filter((p) => p.shape === 'scan')).toHaveLength(1)
    expect(duelist.some((p) => p.shape === 'shard')).toBe(false)
  })

  it('first-welcome spreads three rings, with a boot-up of eight scan lines only for the Duelist', () => {
    expect(spawn('first-welcome', 'wanderer', 'bold').filter((p) => p.shape === 'ring')).toHaveLength(3)
    expect(spawn('first-welcome', 'wanderer', 'bold').filter((p) => p.shape === 'scan')).toHaveLength(0)
    expect(spawn('first-welcome', 'duelist', 'bold').filter((p) => p.shape === 'scan')).toHaveLength(8)
  })
})

describe('chrome effect registry rows', () => {
  it('are all Bold and up, on by default', () => {
    for (const kind of CHROME_KINDS) {
      expect(EFFECTS[kind].minLevel).toBe('bold')
      expect(EFFECTS[kind].effectDefault).toBe(true)
    }
  })

  it('env-switch extras take the environment colour, letter its name from Go crazy and flash earlier for production', () => {
    expect(boostOf('env-switch', { colour: '#ef4444', name: 'Production', prod: true })).toMatchObject({
      colour: '#ef4444', letter: 'crazy', text: 'Production!', flash: 'crazy',
    })
    expect(boostOf('env-switch', { colour: '#4ade80', name: 'Staging', prod: false })).toMatchObject({ flash: 'anime', text: 'Staging!' })
    expect(boostOf('env-switch', {}).text).toBeUndefined()
  })

  it('sign-in gets the title card and full-frame art only for the first sign-in', () => {
    expect(boostOf('sign-in', { first: true })).toMatchObject({ art: true, title: ['開幕', 'EPISODE 1'] })
    expect(boostOf('sign-in', { first: false })).toMatchObject({ art: false, title: undefined })
    expect(boostOf('sign-in', {})).toMatchObject({ art: false, title: undefined })
  })

  it('the welcome and the import card carry their title cards (the import one is skipped under the dialog the report shows in)', () => {
    expect(boostOf('first-welcome')).toMatchObject({ art: true, title: ['ようこそ', 'WELCOME TO POSTBOY'] })
    expect(boostOf('import-done')).toMatchObject({ art: true, title: ['完了', 'IMPORT COMPLETE'] })
  })

  it('readiness-change takes the danger red only for a drop in readiness; file-drop and import-done pop their target', () => {
    expect(boostOf('readiness-change', { dir: 'down' }).danger).toBe(true)
    expect(boostOf('readiness-change', { dir: 'up' }).danger).toBe(false)
    expect(EFFECTS['file-drop'].pop).toBe('squash')
    expect(EFFECTS['import-done'].pop).toBe('squash')
  })

  it('dialogs get no flash at any level and no pop (their position is a transform)', () => {
    expect(boostOf('dialog-open').flash).toBeUndefined()
    expect(EFFECTS['dialog-open']).not.toHaveProperty('pop')
    expect(EFFECTS['dialog-close']).not.toHaveProperty('pop')
  })
})
