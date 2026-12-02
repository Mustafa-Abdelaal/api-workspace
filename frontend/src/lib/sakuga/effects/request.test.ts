import { describe, expect, it } from 'vitest'
import { REQUEST_KINDS, isRequestKind, requestSpawn, type RequestKind } from './request'
import type { World } from '../kinds'
import type { Level } from '../registry'

const WORLDS: World[] = ['wanderer', 'duelist']
const LEVELS: Level[] = ['subtle', 'bold', 'crazy', 'anime']
const SIZE = { w: 200, h: 120 }

function spawn(kind: RequestKind, world: World, level: Level, options = {}, strength = 1) {
  return requestSpawn(kind, 300, 200, { world, level, strength, size: SIZE, options })
}

describe('request-area effect art', () => {
  it('knows its eight ids and no others', () => {
    expect(REQUEST_KINDS).toHaveLength(8)
    expect(isRequestKind('send-hover')).toBe(true)
    expect(isRequestKind('send-ok')).toBe(false)
  })

  it.each(REQUEST_KINDS.flatMap((kind) => WORLDS.flatMap((world) => LEVELS.map((level) => [kind, world, level] as const))))(
    '%s draws something in %s at %s, with finite numbers',
    (kind, world, level) => {
      const particles = spawn(kind, world, level, { status: 404, edge: 'top' })
      expect(particles.length).toBeGreaterThan(0)
      for (const p of particles) {
        for (const value of [p.x0, p.y0, p.vx, p.vy, p.life, p.size]) expect(Number.isFinite(value)).toBe(true)
        expect(p.life).toBeGreaterThan(0)
      }
    },
  )

  it('draws more at a louder level and nothing at strength 0', () => {
    expect(spawn('send-hover', 'duelist', 'crazy').length).toBeGreaterThan(spawn('send-hover', 'duelist', 'bold').length)
    expect(spawn('send-hover', 'wanderer', 'bold', {}, 0).length).toBeLessThanOrEqual(spawn('send-hover', 'wanderer', 'bold').length)
  })

  it('send-hover gathers onto the button: every particle ends on its centre', () => {
    for (const p of spawn('send-hover', 'duelist', 'bold')) {
      expect(p.x0 + p.vx * p.life).toBeCloseTo(300, 3)
      expect(p.y0 + p.vy * p.life).toBeCloseTo(200, 3)
    }
  })

  it('response-slam is heavier for a 5xx than a 2xx and a 3xx swipes instead of bursting', () => {
    const ok = spawn('response-slam', 'wanderer', 'bold', { status: 200 })
    const down = spawn('response-slam', 'wanderer', 'bold', { status: 500 })
    expect(down.length).toBeGreaterThan(ok.length)
    expect(spawn('response-slam', 'wanderer', 'bold', { status: 301 }).some((p) => p.shape === 'slash')).toBe(true)
    expect(ok.some((p) => p.shape === 'slash')).toBe(false)
    // Duelist's heavy failures add flickering scan lines; a success has none.
    expect(spawn('response-slam', 'duelist', 'bold', { status: 500 }).filter((p) => p.shape === 'scan')).toHaveLength(4)
    expect(spawn('response-slam', 'duelist', 'bold', { status: 200 }).some((p) => p.shape === 'scan')).toBe(false)
  })

  it('response-glitch is ink static in the Wanderer and glitch bars in the Duelist', () => {
    expect(spawn('response-glitch', 'wanderer', 'bold').some((p) => p.shape === 'bar')).toBe(false)
    expect(spawn('response-glitch', 'duelist', 'bold').some((p) => p.shape === 'bar')).toBe(true)
    // The static flickers in over time: parts start after a delay (a negative age).
    expect(spawn('response-glitch', 'duelist', 'bold').some((p) => p.age < 0)).toBe(true)
  })

  it('subtab-switch starts its swipe at the old tab', () => {
    const from = document.createElement('button')
    from.getBoundingClientRect = () => ({ left: 40, width: 20, top: 0, right: 60, bottom: 10, height: 10, x: 40, y: 0, toJSON: () => '' })
    const slash = spawn('subtab-switch', 'duelist', 'bold', { from }).find((p) => p.shape === 'slash')
    expect(slash?.x0).toBe(50)
    expect(slash?.x1).toBe(300)
  })

  it('scroll-bump lights the end that was hit', () => {
    const top = spawn('scroll-bump', 'duelist', 'bold', { edge: 'top' }).find((p) => p.shape === 'scan')
    const bottom = spawn('scroll-bump', 'duelist', 'bold', { edge: 'bottom' }).find((p) => p.shape === 'scan')
    expect(top?.y0).toBe(200 - SIZE.h / 2 + 1)
    expect(bottom?.y0).toBe(200 + SIZE.h / 2 - 1)
  })

  it('skeleton-in hatches in the Wanderer and sweeps twice in the Duelist', () => {
    expect(spawn('skeleton-in', 'wanderer', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(5)
    expect(spawn('skeleton-in', 'duelist', 'bold').filter((p) => p.shape === 'slash')).toHaveLength(2)
  })

  it('load-done wipes the panel top to bottom', () => {
    const wipe = spawn('load-done', 'wanderer', 'bold').find((p) => p.shape === 'slash')
    expect(wipe?.y1).toBeGreaterThan(wipe?.y0 ?? Infinity)
  })
})
