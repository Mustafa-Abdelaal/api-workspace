/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ../LICENSE.
 *
 * The art of the tab and Search everywhere effects (docs/plans/SAKUGA-FX-2.md slice 5), ported
 * from the demo's `effects.js`. It shares the request effects' toolkit, so the level's count, size,
 * life and speed multipliers and the Tune strength are applied there; the level extras (rings,
 * frames, brackets, speed lines, flashes, lettering) come from each effect's `boost` data.
 */

import { random, type Particle } from '../kinds'
import { toolkit, type Scene, type Toolkit } from './request'

export const WORKSPACE_KINDS = [
  'tab-switch',
  'tab-open',
  'tab-close',
  'search-open',
  'search-key',
  'search-results',
  'search-move',
  'search-choose',
] as const
export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number]

export function isWorkspaceKind(kind: string): kind is WorkspaceKind {
  return (WORKSPACE_KINDS as readonly string[]).includes(kind)
}

/** How many result rows `search-results` draws on (the rest of a long list stays still). */
const RESULT_ROWS_SHOWN = 7
/** Gap between one row's mark and the next, in ms. */
const ROW_STAGGER = 45

/** Runs `draw`, then holds back everything it added by `delay` ms. */
function later(t: Toolkit, delay: number, draw: () => void): void {
  const from = t.out.length
  draw()
  for (const made of t.out.slice(from)) made.age -= delay
}

const ART: Record<WorkspaceKind, (t: Toolkit) => void> = {
  // The old tab hands over to the new one: a swipe along the bar, a puff where it lands.
  'tab-switch'(t) {
    const from = t.options.from?.getBoundingClientRect()
    const y = t.rect.bottom - 2
    const startX = from ? from.left + from.width / 2 : t.rect.left - 40
    t.slash(startX, y, t.x, y, { width: t.wanderer ? 4 : 2.4 })
    if (!t.wanderer) t.slash(startX, y - 2, t.x, y - 2, { width: 1, colour: t.trim, delay: 40 })
    t.bits(t.x, y - 2, { count: 5, speed: [0.1, 0.25], cap: 360 })
  },
  // A new tab: an ink dash along its top edge (Wanderer) or two scan lines (Duelist), then a burst.
  'tab-open'(t) {
    if (t.wanderer) t.slash(t.rect.left, t.rect.top + 2, t.rect.right, t.rect.top + 2, { width: 3 })
    else {
      t.scanline(t.x, t.rect.top, t.w + 20)
      t.scanline(t.x, t.rect.bottom, t.w + 20)
    }
    t.bits(t.x, t.y, { count: 6, cap: 420 })
  },
  // A tab goes: crossed out in ink with dust dropping away, or shattered into falling shards.
  'tab-close'(t) {
    const { left, right, top, bottom } = t.rect
    if (t.wanderer) {
      t.slash(left, top, right, bottom, { width: 3.2 })
      t.slash(right, top, left, bottom, { width: 3.2, delay: 70 })
      for (let i = 0; i < t.n(7); i++) {
        t.puff(t.x + random(-t.w / 3, t.w / 3), t.y, t.dust, { gravity: 0.0001, vy: 0.02, life: 400 })
      }
    } else {
      for (let i = 0; i < t.n(14); i++) {
        t.shard(t.x + random(-t.w / 3, t.w / 3), t.y, i % 3 === 0 ? t.danger : t.accent, 0.08, 0.3, {
          gravity: 0.0006, size: random(2, 5), life: 380,
        })
      }
      t.scanline(t.x, t.y, t.w + 30)
    }
  },
  // Search opens: ripples from the field and a swipe along the top (Wanderer), scan lines sweeping down (Duelist).
  'search-open'(t) {
    const { left, right, top, bottom } = t.rect
    const fieldY = top + 28
    if (t.wanderer) {
      for (let i = 0; i < 3; i++) t.ring(t.x, fieldY, t.dust, 10, 90).age = -i * 70
      t.slash(left, top + 1, right, top + 1, { width: 3.5 })
    } else {
      for (let i = 0; i < 5; i++) t.scanline(t.x, top + (i * (bottom - top)) / 5, t.w, { life: 220, delay: i * 40 })
      t.ring(t.x, fieldY, t.accent, 10, 70)
      t.slash(left, top + 1, right, top + 1, { width: 1.6 })
    }
  },
  // One key typed in the search field: flecks (Wanderer) or sparks and a shard (Duelist) off the caret.
  'search-key'(t) {
    const cap = 340
    for (let i = 0; i < t.n(2); i++) {
      if (t.wanderer) t.stroke(t.x, t.y, i ? t.accent : t.ink, 0.1, 0.22, { size: random(4, 8), gravity: -0.0003 }, cap)
      else t.spark(t.x, t.y, t.trim, { life: 240, gravity: -0.0003 }, cap)
    }
    if (!t.wanderer) t.shard(t.x, t.y, t.accent, 0.1, 0.2, { size: random(2, 4), life: 220 }, cap)
  },
  // The first list of a search: a mark at each row's edge, one after another.
  'search-results'(t) {
    const rows = (t.options.rows ?? []).slice(0, RESULT_ROWS_SHOWN)
    rows.forEach((row, i) => {
      const r = row.getBoundingClientRect()
      const y = r.top + r.height / 2
      later(t, i * ROW_STAGGER, () => {
        if (t.wanderer) t.slash(r.left + 6, y, r.left + 28, y, { width: 2.4, ms: t.lf(220, 420) })
        else t.scanline(r.left + r.width / 2, y, r.width, { life: 200 })
        t.bits(r.left + 8, y, { count: 2, extra: 0, cap: 360 })
      })
    })
  },
  // The highlight moves a row: a slash from the old row to the new one.
  'search-move'(t) {
    const from = t.options.from?.getBoundingClientRect()
    const x = t.rect.left + 16
    const fromY = from ? from.top + from.height / 2 : t.y - 24
    t.slash(x, fromY, x, t.y, { width: t.wanderer ? 3.5 : 2, ms: t.lf(220, 420) })
    if (!t.wanderer) t.spark(t.rect.left + 8, t.y, t.trim, { life: 200 }, 300)
    t.bits(t.rect.left + 10, t.y, { count: 2, extra: 0, cap: 300 })
  },
  // A result is picked: a burst from its row and a ring.
  'search-choose'(t) {
    t.bits(t.x, t.y, { count: 12, speed: [0.25, 0.5] })
    t.ring(t.x, t.y, t.accent, 8, 40)
  },
}

/** One tab or search effect's particles at (x, y), already scaled to the level and Tune strength. */
export function workspaceSpawn(kind: WorkspaceKind, x: number, y: number, scene: Scene): Particle[] {
  const t = toolkit(x, y, scene)
  ART[kind](t)
  return t.out
}
