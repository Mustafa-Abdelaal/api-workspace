/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ../LICENSE.
 *
 * The art of the typing, focus, variable and copy effects (docs/plans/SAKUGA-FX-2.md slice 7),
 * ported from the demo's `effects.js` / `effects2.js`. It shares the request effects' toolkit, so
 * the level's multipliers and the Tune strength are applied there; the level extras (rings,
 * frames, speed lines, lettering) come from each effect's `boost` data.
 */

import { random, token, type Particle } from '../kinds'
import { toolkit, type Scene, type Toolkit } from './request'

export const TYPING_KINDS = [
  'type-key',
  'type-enter',
  'focus-ignite',
  'var-resolve',
  'var-missing',
  'copy-pop',
] as const
export type TypingKind = (typeof TYPING_KINDS)[number]

export function isTypingKind(kind: string): kind is TypingKind {
  return (TYPING_KINDS as readonly string[]).includes(kind)
}

/** The warning colour of `var-missing` (amber, as the missing-variable chip). */
const AMBER = '#eab308'

/** An ink check mark brushed in two strokes, `s` times its base size, centred on (x, y). */
export function checkMark(t: Toolkit, x: number, y: number, colour: string, s: number): void {
  t.slash(x - 9 * s, y, x - 3 * s, y + 6 * s, { width: (t.wanderer ? 3.2 : 2) * s, colour, bend: 0, ms: t.lf(240, 480) })
  t.slash(x - 3 * s, y + 6 * s, x + 10 * s, y - 8 * s, { width: (t.wanderer ? 3.6 : 2.2) * s, colour, bend: 0, delay: 70, ms: t.lf(260, 520) })
}

const ART: Record<TypingKind, (t: Toolkit) => void> = {
  // One key typed: a fleck and a speck (Wanderer) or a micro shard and a spark (Duelist) off the caret, and the typed character floating up from Bold.
  'type-key'(t) {
    const cap = 320
    for (let i = 0; i < t.n(1); i++) {
      if (t.wanderer) t.stroke(t.x, t.y, t.accent, 0.08, 0.16, { size: random(4, 7), life: 200, gravity: -0.0002 }, cap)
      else t.shard(t.x, t.y, t.accent, 0.1, 0.2, { size: random(2, 4), life: 200, gravity: -0.0002 }, cap)
    }
    for (let i = 0; i < t.n(1); i++) {
      if (t.wanderer) t.puff(t.x, t.y, t.dust, { life: 240, size: 2, gravity: -0.0003 }, cap)
      else t.spark(t.x, t.y, t.trim, { life: 200, gravity: -0.0003 }, cap)
    }
    if (t.lvl >= 2) t.ring(t.x, t.y, t.accent, 2, 12, 240)
    const char = t.options.char
    if (t.lvl >= 1 && char) {
      t.add('text', t.x, t.y - 4, t.accent, {
        text: char,
        size: 11 + t.lvl * 2,
        vy: -0.05,
        life: t.lf(260, 520),
        angle: t.wanderer ? random(-0.3, 0.3) : 0,
        outline: t.wanderer ? token('--background', t.ink) : undefined,
        glow: t.wanderer ? undefined : t.accent,
        jitter: t.wanderer ? 0.8 : undefined,
      })
    }
  },
  // Enter in a field: a slash under the input, a ring and a burst at the caret.
  'type-enter'(t) {
    const x = t.options.caret?.x ?? t.x
    const { left, right, bottom } = t.rect
    t.slash(left + 4, bottom - 1, right - 4, bottom - 1, { width: t.wanderer ? 4 : 2.2 })
    t.ring(x, t.y, t.accent, 4, 26, t.lf(300, 560))
    t.bits(x, t.y, { count: 8, speed: [0.15, 0.35], cap: 480 })
  },
  // A field takes focus: an ink underline drawn under it (Wanderer) or a glow line and closing brackets (Duelist).
  'focus-ignite'(t) {
    const { left, right, bottom } = t.rect
    t.slash(left + 2, bottom, right - 2, bottom, { width: t.wanderer ? 3.2 : 2, ms: t.lf(260, 520) })
    if (!t.wanderer && t.w > 0) t.brackets(t.x, t.y, t.w, t.h, 8)
  },
  // A {{variable}} that has a value: a check brushed over it with a ring (Duelist adds lock-on brackets).
  'var-resolve'(t) {
    checkMark(t, t.x, t.y - 1, t.wanderer ? t.ink : t.accent, t.lvl >= 2 ? 1.3 : 1)
    t.ring(t.x, t.y, t.accent, 6, 22)
    if (!t.wanderer) t.brackets(t.x, t.y, 62, 22, 14)
    t.bits(t.x, t.y, { count: 5, speed: [0.12, 0.26], cap: 420 })
  },
  // A {{variable}} with no value: a wobbly amber underline (Wanderer) or a warning triangle with hazard bars (Duelist), and a "!".
  'var-missing'(t) {
    if (t.wanderer) {
      for (let i = 0; i < 4; i++) {
        t.slash(t.x - 34 + i * 17, t.y + 9, t.x - 17 + i * 17, t.y + (i % 2 ? 4 : 13), {
          colour: AMBER, width: 3, bend: 0, delay: i * 40, ms: t.lf(240, 460),
        })
      }
      for (let i = 0; i < t.n(5); i++) t.stroke(t.x, t.y, AMBER, 0.15, 0.3, { size: random(6, 10) })
    } else {
      const apex = [t.x, t.y - 16]
      const left = [t.x - 15, t.y + 10]
      const right = [t.x + 15, t.y + 10]
      t.slash(apex[0], apex[1], left[0], left[1], { colour: AMBER, width: 2.2, bend: 0 })
      t.slash(left[0], left[1], right[0], right[1], { colour: AMBER, width: 2.2, bend: 0, delay: 40 })
      t.slash(right[0], right[1], apex[0], apex[1], { colour: AMBER, width: 2.2, bend: 0, delay: 80 })
      t.glitch(t.x, t.y, 120, 26, 8)
      for (let i = 0; i < t.n(6); i++) t.shard(t.x, t.y, AMBER, 0.2, 0.4)
    }
    t.add('text', t.x, t.y - 24, AMBER, {
      text: '!',
      size: 20,
      life: t.lf(380, 700),
      angle: 0,
      glow: t.wanderer ? undefined : AMBER,
      outline: t.wanderer ? token('--background', t.ink) : undefined,
    })
  },
  // A copy went through: a small ring and a few flicks or sparks float up off the button.
  'copy-pop'(t) {
    t.ring(t.x, t.y, t.wanderer ? t.dust : t.accent, 3, 16, t.lf(240, 440))
    for (let i = 0; i < t.n(3); i++) {
      if (t.wanderer) t.stroke(t.x, t.y, t.accent, 0.08, 0.16, { size: random(4, 6), gravity: -0.0003 }, 380)
      else t.spark(t.x, t.y, t.trim, { gravity: -0.0003, life: 240 }, 380)
    }
  },
}

/** One typing, focus, variable or copy effect's particles at (x, y), already scaled to the level and Tune strength. */
export function typingSpawn(kind: TypingKind, x: number, y: number, scene: Scene): Particle[] {
  const t = toolkit(x, y, scene)
  ART[kind](t)
  return t.out
}
