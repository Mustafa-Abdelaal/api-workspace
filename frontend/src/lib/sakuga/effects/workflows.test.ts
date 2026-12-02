import { describe, expect, it } from 'vitest'
import { WORKFLOW_KINDS, isWorkflowKind, workflowSpawn, type WorkflowKind } from './workflows'
import { boostParticles } from '../boost'
import type { World } from '../kinds'
import type { EffectOptions, Level } from '../registry'

const WORLDS: World[] = ['wanderer', 'duelist']
const LEVELS: Level[] = ['bold', 'crazy', 'anime']
const SIZE = { w: 120, h: 24 }

function card(top: number): Element {
  const element = document.createElement('div')
  element.getBoundingClientRect = () => new DOMRect(10, top, 300, 40)
  return element
}

function spawn(kind: WorkflowKind, world: World, level: Level, options: EffectOptions = {}) {
  return workflowSpawn(kind, 300, 200, { world, level, strength: 1, size: SIZE, options })
}

describe('Workflow effect art', () => {
  it('knows its seven ids and no others', () => {
    expect(WORKFLOW_KINDS).toHaveLength(7)
    expect(isWorkflowKind('step-combo')).toBe(true)
    expect(isWorkflowKind('run-charge')).toBe(false)
    expect(isWorkflowKind('row-drop')).toBe(false)
  })

  it.each(WORKFLOW_KINDS.flatMap((kind) => WORLDS.flatMap((world) => LEVELS.map((level) => [kind, world, level] as const))))(
    '%s draws something in %s at %s, with finite numbers',
    (kind, world, level) => {
      const particles = spawn(kind, world, level, { n: 6, step: card(80), from: card(40) })
      expect(particles.length).toBeGreaterThan(0)
      for (const p of particles) {
        for (const value of [p.x0, p.y0, p.vx, p.vy, p.life, p.size]) expect(Number.isFinite(value)).toBe(true)
        expect(p.life).toBeGreaterThan(0)
      }
    },
  )

  it('step-combo escalates with the count: speed lines from 3, a shout and a flash from 5', () => {
    const shapes = (n: number) => new Set(spawn('step-combo', 'wanderer', 'bold', { n }).map((p) => p.shape))
    expect(shapes(2).has('speedline')).toBe(false)
    expect(shapes(3).has('speedline')).toBe(true)
    expect(shapes(4).has('text')).toBe(false)
    expect(shapes(5).has('flash')).toBe(true)
    expect(spawn('step-combo', 'duelist', 'bold', { n: 5 }).find((p) => p.shape === 'text')?.text).toBe('×5!')
  })

  it('step-combo adds full-frame art at Anime opening only from 5, and never a title card', () => {
    const extras = (n: number) => boostParticles('step-combo', 'wanderer', 300, 200, SIZE, 'anime', 1, { n })
    expect(extras(4)).toHaveLength(0)
    expect(extras(5).length).toBeGreaterThan(0)
    expect(extras(5).some((p) => p.shape === 'title')).toBe(false)
  })

  it('step-combo-break zigzags across the failing step', () => {
    const cracks = spawn('step-combo-break', 'duelist', 'bold', { step: card(80) }).filter((p) => p.shape === 'slash')
    expect(cracks).toHaveLength(4)
    expect(cracks[0].x0).toBe(14)
    expect(cracks[3].x1).toBe(306)
  })

  it('step-reorder swipes from the old slot to the new one', () => {
    const swipe = spawn('step-reorder', 'wanderer', 'bold', { from: card(40) }).find((p) => p.shape === 'slash')
    expect(swipe?.y0).toBe(60)
    expect(swipe?.y1).toBe(200)
  })

  it('run-stop stamps 止 in the Wanderer world and STOP in the Duelist one', () => {
    const stamp = (world: World) => spawn('run-stop', world, 'bold').find((p) => p.shape === 'text')?.text
    expect(stamp('wanderer')).toBe('止!')
    expect(stamp('duelist')).toBe('STOP')
  })
})
