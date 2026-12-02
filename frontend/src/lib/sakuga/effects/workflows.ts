/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ../LICENSE.
 *
 * The art of the Workflow effects (docs/plans/SAKUGA-FX-2.md slice 10), ported from the demo's
 * `effects.js` / `effects2.js`. It shares the request effects' toolkit, so the level's count, size,
 * life and speed multipliers and the Tune strength are applied there; the level extras (rings,
 * frames, speed lines, full-frame art, screen shake) come from each effect's `boost` data. The
 * step combo's own escalation depends on its count, so it is drawn here. A step's drag uses the
 * sidebar tree's `row-pickup` and `row-drop`.
 */

import { random, type Particle } from '../kinds'
import { toolkit, type Scene, type Toolkit } from './request'

export const WORKFLOW_KINDS = [
  'run-start',
  'run-stop',
  'step-reorder',
  'step-combo',
  'step-combo-break',
  'streak-up',
  'streak-break',
] as const
export type WorkflowKind = (typeof WORKFLOW_KINDS)[number]

export function isWorkflowKind(kind: string): kind is WorkflowKind {
  return (WORKFLOW_KINDS as readonly string[]).includes(kind)
}

/** The combo count from which speed lines join, and from which the shout and the flash do. */
const COMBO_SPEED = 3
const COMBO_SHOUT = 5
/** The count past which a longer combo stops getting bigger. */
const COMBO_CEILING = 12

/** Lines flying out of (t.x, t.y): wedges of ink (Wanderer) or thin blades (Duelist). */
function speedLines(t: Toolkit, count: number, reach: number): void {
  for (let i = 0; i < count; i++) {
    t.add('speedline', t.x, t.y, t.wanderer ? t.ink : t.accent, {
      angle: (i / count) * Math.PI * 2 + random(-0.12, 0.12),
      r0: 18 + random(0, 14),
      r1: reach * random(0.7, 1.25),
      life: t.lf(220, 520),
      lw: t.wanderer ? random(1.5, 3) : random(1, 1.8),
      wedge: t.wanderer,
      alpha: 0.8,
    })
  }
}

/** Comic lettering over the target, no smaller than `min` px. */
function shout(t: Toolkit, text: string, min: number, colour: string): void {
  t.add('text', t.x, t.y, colour, {
    text,
    size: Math.max(t.letter, min),
    life: t.lf(380, 760),
    angle: t.wanderer ? -0.14 : 0,
    outline: t.wanderer ? t.background : undefined,
    glow: t.wanderer ? undefined : t.accent,
  })
}

const ART: Record<WorkflowKind, (t: Toolkit) => void> = {
  // A run starts: ink speed lines and dust off the Run button, or shards converging and two scan lines.
  'run-start'(t) {
    if (t.wanderer) {
      speedLines(t, 8, 60)
      for (let i = 0; i < t.n(4); i++) t.puff(t.x, t.y, t.dust)
    } else {
      for (let i = 0; i < t.n(6); i++) t.converge(t.x, t.y, t.accent, 36, 220, 'shard')
      for (const dy of [-12, 12]) t.scanline(t.x, t.y + dy, 120, { delay: 200 })
    }
  },
  // Stop: a heavy red stroke across the step and its stamp; Duelist locks it with a second blade.
  'run-stop'(t) {
    const { left, right } = t.rect
    t.slash(left - 10, t.y, right + 10, t.y, { colour: t.danger, width: t.wanderer ? 8 : 3, bend: 0, ms: t.lf(260, 520) })
    if (!t.wanderer) {
      t.slash(right + 10, t.y + 6, left - 10, t.y + 6, { width: 1.6, delay: 50 })
      t.scanline(t.x, t.y, t.w, { life: 220 })
    }
    t.bits(t.x, t.y, { count: 10, colour: t.danger, speed: [0.25, 0.5], size: t.wanderer ? [8, 13] : [4, 8] })
    shout(t, t.wanderer ? '止!' : 'STOP', 26, t.danger)
  },
  // A step moved: a swipe from the old slot to the new one, then a ring and dust where it landed.
  'step-reorder'(t) {
    const from = t.options.from?.getBoundingClientRect()
    const fromY = from ? from.top + from.height / 2 : t.y - 60
    const x = t.rect.left + 34
    t.slash(x, fromY, x, t.y, { width: t.wanderer ? 5 : 2.2, ms: t.lf(300, 560), bend: t.wanderer ? 0.15 : 0 })
    t.ring(x, t.y, t.accent, 6, 34).age = -140
    for (let i = 0; i < t.n(6); i++) {
      if (t.wanderer) t.puff(x, t.y, t.dust, { age: -140 }, 460)
      else t.shard(x, t.y, t.accent, 0.15, 0.35, { age: -140 }, 460)
    }
  },
  // A step passed in a row: a burst on the badge and a line under the step; louder as the count grows.
  'step-combo'(t) {
    const count = t.options.n ?? 1
    const grown = Math.min(count, COMBO_CEILING)
    const burst = Math.round(5 * Math.min(3, 1 + count / 4))
    for (let i = 0; i < burst; i++) {
      if (t.wanderer) t.stroke(t.x, t.y, t.accent, 0.18, 0.38)
      else t.shard(t.x, t.y, t.accent, 0.2, 0.42)
    }
    t.ring(t.x, t.y, t.accent, 6, 18 + grown * 6)
    const step = t.options.step?.getBoundingClientRect()
    if (step) {
      const width = t.wanderer ? 2.4 + grown * 0.4 : 1.4 + grown * 0.2
      t.slash(step.left + 6, step.bottom - 2, step.right - 6, step.bottom - 2, { width, colour: t.accent })
    }
    if (count >= COMBO_SPEED) speedLines(t, 6 + grown * 2, 60 + grown * 14)
    if (count >= COMBO_SHOUT) {
      shout(t, `×${count}!`, 24 + grown, t.ink)
      t.add('flash', 0, 0, t.wanderer ? '#FFF6E6' : '#CFF6FF', { a0: 0.1, w: 0, h: 0, life: 150 })
    }
  },
  // The combo ends: a zigzag crack across the failing step and the counter falling apart. No shake.
  'step-combo-break'(t) {
    const step = t.options.step?.getBoundingClientRect()
    if (step) {
      const y = step.top + step.height / 2
      const points = [[0, -6], [0.3, 8], [0.5, -9], [0.72, 7], [1, -4]].map(
        ([along, off]) => ({ x: step.left + 4 + (step.width - 8) * along, y: y + off }),
      )
      for (let i = 1; i < points.length; i++) {
        t.slash(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, {
          colour: t.danger, width: t.wanderer ? 3.4 : 1.8, bend: 0, delay: (i - 1) * 30,
        })
      }
    }
    if (t.wanderer) {
      for (let i = 0; i < t.n(6); i++) t.puff(t.x, t.y, t.deep, { gravity: 0.0003 }, 560)
    } else {
      for (let i = 0; i < t.n(12); i++) {
        t.shard(t.x, t.y, i % 2 ? t.danger : t.accent, 0.1, 0.3, { gravity: 0.0007, size: random(2, 5) })
      }
    }
  },
  // The green streak grows: a small flare off the badge. No lettering and no screen effect.
  'streak-up'(t) {
    t.ring(t.x, t.y, t.accent, 4, 22)
    for (let i = 0; i < t.n(4); i++) {
      if (t.wanderer) t.stroke(t.x, t.y, t.accent, 0.1, 0.22, { size: random(4, 7) })
      else t.spark(t.x, t.y, t.trim, { life: 240 })
    }
  },
  // The streak ends quietly: one settling puff (Wanderer) or one faint scan line (Duelist).
  'streak-break'(t) {
    if (t.wanderer) t.puff(t.x, t.y, t.dust, { vx: 0, vy: 0.01, gravity: 0, life: 420 }, 600)
    else t.scanline(t.x, t.y, t.w + 16, { life: 260 })
  },
}

/** One Workflow effect's particles at (x, y), already scaled to the level and Tune strength. */
export function workflowSpawn(kind: WorkflowKind, x: number, y: number, scene: Scene): Particle[] {
  const t = toolkit(x, y, scene)
  ART[kind](t)
  return t.out
}
