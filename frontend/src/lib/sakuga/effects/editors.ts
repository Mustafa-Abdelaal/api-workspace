/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ../LICENSE.
 *
 * The art of the request editors' and controls' effects (docs/plans/SAKUGA-FX-2.md slice 8),
 * ported from the demo's `effects.js` / `effects2.js`. It shares the request effects' toolkit, so
 * the level's count, size, life and speed multipliers and the Tune strength are applied there; the
 * level extras (rings, frames, speed lines, lettering) come from each effect's `boost` data.
 * `subtab-switch` and `tick` are not here: the first is a request effect, the second is one of the
 * nine that shipped first.
 */

import { random, type Particle } from '../kinds'
import { toolkit, type Scene } from './request'
import type { Toolkit } from './request'

export const EDITOR_KINDS = ['method-change', 'row-add', 'row-remove', 'untick', 'token-refresh'] as const
export type EditorKind = (typeof EDITOR_KINDS)[number]

export function isEditorKind(kind: string): kind is EditorKind {
  return (EDITOR_KINDS as readonly string[]).includes(kind)
}

const ART: Record<EditorKind, (t: Toolkit) => void> = {
  // The method select changes: a burst and a ring in the new method's colour, and a frame round the select.
  'method-change'(t) {
    const colour = t.options.colour ?? t.accent
    for (let i = 0; i < t.n(10); i++) {
      if (t.wanderer) t.stroke(t.x, t.y, colour, 0.2, 0.4, {}, 460)
      else t.shard(t.x, t.y, colour, 0.25, 0.45, {}, 460)
    }
    if (t.wanderer) for (let i = 0; i < t.n(5); i++) t.puff(t.x, t.y, t.dust, {}, 460)
    else t.scanline(t.x, t.y, 120)
    t.ring(t.x, t.y, colour, 8, 36)
    if (t.w > 0) t.frame(t.x, t.y, t.w, t.h, colour, 6)
  },
  // A row is added: a line drawn under it and dust at its left (Wanderer), a scan line and brackets (Duelist).
  'row-add'(t) {
    const { left, right, bottom } = t.rect
    if (t.wanderer) {
      t.slash(left, bottom - 1, right, bottom - 1, { width: 3 })
      for (let i = 0; i < t.n(4); i++) t.puff(left + 14, t.y, t.dust, { life: 340 }, 460)
    } else {
      t.scanline(t.x, t.y, t.w, { life: 220 })
      t.brackets(t.x, t.y, t.w, t.h, 12)
      t.bits(left + 14, t.y, { count: 4, extra: 2, cap: 420 })
    }
  },
  // A row is removed: struck through in red ink with dust (Wanderer), shattered into falling shards (Duelist).
  'row-remove'(t) {
    const { left, right } = t.rect
    if (t.wanderer) {
      t.slash(left, t.y + 3, right, t.y - 3, { colour: t.danger, width: 3.5 })
      for (let i = 0; i < t.n(6); i++) {
        t.puff(t.x + random(-t.w / 3, t.w / 3), t.y, t.deep, { life: 360 }, 480)
      }
    } else {
      for (let i = 0; i < t.n(12); i++) {
        t.shard(left + random(0, t.w), t.y, t.danger, 0.05, 0.25, { gravity: 0.0007, size: random(2, 5), life: 360 })
      }
      t.scanline(t.x, t.y, t.w, { life: 200 })
    }
  },
  // A checkbox is unticked: bits pull in to the box and a ring shrinks into it (the mirror of tick).
  untick(t) {
    for (let i = 0; i < t.n(5); i++) t.converge(t.x, t.y, t.wanderer ? t.dust : t.accent, 22, 200, t.wanderer ? 'stroke' : 'shard')
    t.ring(t.x, t.y, t.wanderer ? t.dust : t.accent, 14, -11, t.lf(220))
  },
  // A new token is stored: a ring closes on the control and a few bits orbit into it.
  'token-refresh'(t) {
    t.ring(t.x, t.y, t.accent, 20, -14, t.lf(300, 520))
    for (let i = 0; i < t.n(4); i++) t.converge(t.x, t.y, t.wanderer ? t.dust : t.trim, 26, 260, t.wanderer ? 'stroke' : 'spark')
  },
}

/** One editor or control effect's particles at (x, y), already scaled to the level and Tune strength. */
export function editorSpawn(kind: EditorKind, x: number, y: number, scene: Scene): Particle[] {
  const t = toolkit(x, y, scene)
  ART[kind](t)
  return t.out
}
