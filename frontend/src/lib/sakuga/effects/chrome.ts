/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ../LICENSE.
 *
 * The art of the chrome effects (docs/plans/SAKUGA-FX-2.md slice 9): the account and
 * environment menus, every dialog, the environment switch, signing in and signing out (9a), and
 * the import, empty-state, welcome, sync and readiness moments (9b). Ported
 * from the demo's `effects.js` / `effects2.js`. It shares the request effects' toolkit, so the
 * level's count, size, life and speed multipliers and the Tune strength are applied there; the
 * level extras (rings, frames, speed lines, flashes, lettering, title card) come from each
 * effect's `boost` data.
 */

import { random, type Particle } from '../kinds'
import { toolkit, type Scene, type Toolkit } from './request'
import { checkMark } from './typing'

export const CHROME_KINDS = [
  'menu-toggle', 'dialog-open', 'dialog-close', 'env-switch', 'sign-in', 'sign-out',
  'file-drop', 'import-done', 'sync-push', 'readiness-change', 'empty-appear', 'first-welcome',
] as const
export type ChromeKind = (typeof CHROME_KINDS)[number]

export function isChromeKind(kind: string): kind is ChromeKind {
  return (CHROME_KINDS as readonly string[]).includes(kind)
}

/** Petals and dust (Wanderer) or data shards (Duelist) falling from the top of the window. */
function fall(t: Toolkit, count: number): void {
  for (let i = 0; i < count; i++) {
    const x = random(0, window.innerWidth)
    if (t.wanderer) {
      t.add('puff', x, -10, i % 3 ? t.dust : t.accent, {
        vx: random(-0.03, 0.05), vy: random(0.08, 0.2), gravity: 0.00005, size: random(2, 4), growth: 1,
        life: random(900, 1500), delay: random(0, 500), alpha: 1.6,
      })
    } else {
      t.add('shard', x, -10, i % 3 ? t.accent : t.trim, {
        vx: 0, vy: random(0.12, 0.3), angle: Math.PI / 2, size: random(3, 6), life: random(800, 1300), delay: random(0, 500),
      })
    }
  }
}

/** The most new rows a sync push draws its marks on. */
const SYNC_ROWS = 5

/** Starts `particle` after `ms` (a negative age is a start delay). */
function after(particle: Particle, ms: number): Particle {
  particle.age = -ms
  return particle
}

const ART: Record<ChromeKind, (t: Toolkit) => void> = {
  // A menu opens: a slash drops down its edge (Wanderer) or scan lines sweep down it (Duelist), a ring and a burst at the trigger. Closing pulls it all back in.
  'menu-toggle'(t) {
    const open = t.options.open !== false
    const menu = t.options.menu?.getBoundingClientRect()
    if (open) {
      if (menu) {
        if (t.wanderer) t.slash(menu.left + 2, menu.top, menu.left + 2, menu.bottom, { width: 3 })
        else {
          for (let i = 0; i < 4; i++) t.scanline(menu.left + menu.width / 2, menu.top + (i * menu.height) / 4, menu.width, { life: 200, delay: i * 40 })
        }
      }
      t.ring(t.x, t.y, t.wanderer ? t.dust : t.accent, 8, 34)
      t.bits(t.x, t.y, { count: 4, cap: 360 })
    } else {
      for (let i = 0; i < t.n(6); i++) t.converge(t.x, t.y, t.wanderer ? t.dust : t.accent, 28, 200, t.wanderer ? 'stroke' : 'shard')
      if (menu) t.slash(menu.left + 2, menu.bottom, menu.left + 2, menu.top, { width: 2, alpha: 0.7 })
    }
  },
  // A dialog opens: an ink frame grows out from it with dust at its corners (Wanderer), or HUD brackets close on its corners with a scan line across its top (Duelist).
  'dialog-open'(t) {
    const { left, right, top, bottom } = t.rect
    if (t.wanderer) {
      t.frame(t.x, t.y, t.w, t.h, t.accent, 16)
      for (const [px, py] of [[left, top], [right, top], [left, bottom], [right, bottom]]) t.puff(px, py, t.dust, { life: 360 }, 480)
    } else {
      t.brackets(t.x, t.y, t.w, t.h, 60)
      t.scanline(t.x, top, t.w, { life: 240 })
      t.ring(t.x, top, t.accent, 6, 60)
    }
  },
  // A dialog closes: its frame shrinks back and bits pull in to its centre. Faster than the open, and nothing louder.
  'dialog-close'(t) {
    t.frame(t.x, t.y, t.w, t.h, t.accent, -22).life = t.lf(240, 440)
    for (let i = 0; i < t.n(6); i++) t.converge(t.x, t.y, t.wanderer ? t.dust : t.accent, 40, 220, t.wanderer ? 'stroke' : 'shard')
  },
  // Another environment: a band in its colour sweeps the top bar, a ring on the picker and a burst; Production is heavier and red.
  'env-switch'(t) {
    const colour = t.options.colour ?? t.accent
    const prod = t.options.prod === true
    const bar = t.options.bar?.getBoundingClientRect()
    if (bar) {
      const y = bar.top + bar.height / 2
      t.slash(bar.left, y, bar.right, y, { colour, width: t.wanderer ? 16 : 4, ms: t.lf(300, 600), alpha: prod ? 0.9 : 0.55 })
    }
    t.ring(t.x, t.y, colour, 8, 44)
    t.bits(t.x, t.y, {
      count: prod ? 14 : 8,
      colour,
      speed: [0.25, 0.5],
      size: prod ? (t.wanderer ? [8, 13] : [4, 8]) : undefined,
    })
    if (prod && !t.wanderer && bar) {
      for (let i = 0; i < 4; i++) t.add('scan', bar.left + bar.width / 2, bar.top + i * 10, t.danger, { size: bar.width, life: t.lf(200), delay: i * 40 })
    }
  },
  // Signing in: two bands part from the card like curtains and its content dissolves (Wanderer), or brackets collapse on it with an unlock scan (Duelist).
  'sign-in'(t) {
    const width = window.innerWidth
    const colour = t.wanderer ? t.ink : t.accent
    const band = { width: t.wanderer ? 26 : 5, colour, alpha: 0.7, ms: t.lf(360, 700) }
    t.slash(t.x, t.y, -40, t.y - 20, band)
    t.slash(t.x, t.y, width + 40, t.y + 20, band)
    if (t.wanderer) {
      for (let i = 0; i < t.n(12); i++) {
        t.puff(t.x + random(-t.w / 2, t.w / 2), t.y + random(-t.h / 3, t.h / 3), t.dust, { life: 420 }, 640)
      }
    } else {
      t.brackets(t.x, t.y, t.w, t.h, 50)
      for (let i = 0; i < 4; i++) t.scanline(t.x, t.rect.top + (i * t.h) / 4, t.w, { delay: i * 50, life: 220 })
    }
    t.ring(t.x, t.y, t.wanderer ? t.dust : t.accent, 10, 80)
    t.bits(t.x, t.y, { count: 10, speed: [0.3, 0.55] })
  },
  // Signing out: two heavy ink curtains close from the sides with dust falling (Wanderer), or scan lines collapse to the middle and the screen glitches (Duelist).
  'sign-out'(t) {
    const width = window.innerWidth
    const height = window.innerHeight
    const y = height / 2
    if (t.wanderer) {
      t.slash(-40, y - 60, width * 0.55, y, { width: 70, colour: t.ink, alpha: 0.7, ms: t.lf(380, 700) })
      t.slash(width + 40, y + 60, width * 0.45, y, { width: 70, colour: t.ink, alpha: 0.7, ms: t.lf(380, 700) })
      fall(t, t.n(8))
    } else {
      for (let i = 0; i < 6; i++) t.scanline(width / 2, y + (i - 3) * 60, width, { delay: i * 35, life: 260 })
      t.glitch(width / 2, y, width, height * 0.6, 14)
    }
    t.bits(t.x, t.y, { count: 8, speed: [0.2, 0.4] })
  },

  // A file is dropped on the import zone: a heavy ink stamp with flat dust along the bottom and short impact strokes (Wanderer), or HUD brackets snapping on with a scan line and shards (Duelist). The zone itself squashes through `pop`.
  'file-drop'(t) {
    t.ring(t.x, t.y, t.wanderer ? t.dust : t.accent, 10, 60)
    if (t.wanderer) {
      for (let i = 0; i < t.n(8); i++) {
        t.puff(t.rect.left + random(0, t.w), t.rect.bottom - 4, t.dust, { vy: -0.01, vx: random(-0.08, 0.08), life: 420 }, 600)
      }
      for (let i = 0; i < t.n(6); i++) t.stroke(t.x, t.y, t.ink, 0.25, 0.5, { size: random(8, 14) })
    } else {
      t.brackets(t.x, t.y, t.w, t.h, 36)
      t.scanline(t.x, t.y, t.w, { life: 220 })
      for (let i = 0; i < t.n(10); i++) t.shard(t.x, t.y, t.accent, 0.25, 0.5)
    }
  },
  // An import finished: a big check is brushed (Wanderer) or cut by a blade (Duelist), a ring spreads, bits burst and petals or data shards fall.
  'import-done'(t) {
    checkMark(t, t.x, t.y, t.wanderer ? t.ink : t.accent, 2.2)
    after(t.ring(t.x, t.y, t.accent, 14, 80), 80)
    t.bits(t.x, t.y, { count: 12, speed: [0.25, 0.5] })
    fall(t, t.n(10))
  },
  // A push added synced endpoints: paper slips (Wanderer) or data packet blades (Duelist) stream in from the top right to the sidebar, bits converge, a ring lands, and each new row is marked.
  'sync-push'(t) {
    const width = window.innerWidth
    for (let i = 0; i < 3; i++) {
      t.slash(width - 30 - i * 30, 50, t.x, t.y, { width: t.wanderer ? 4 : 1.8, delay: i * 70, ms: t.lf(320, 620), bend: t.wanderer ? 0.18 : 0.04 })
    }
    for (let i = 0; i < t.n(8); i++) after(t.converge(t.x, t.y, t.wanderer ? t.dust : t.accent, 70, 320, t.wanderer ? 'stroke' : 'shard'), 180)
    after(t.ring(t.x, t.y, t.accent, 6, 40), 300)
    ;(t.options.rows ?? []).slice(0, SYNC_ROWS).forEach((row, i) => {
      const r = row.getBoundingClientRect()
      const delay = 320 + i * 90
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      if (t.wanderer) after(t.ring(r.left + 14, cy, t.accent, 4, 22), delay)
      else after(t.brackets(cx, cy, r.width, r.height, 8), delay)
      t.bits(r.left + 14, cy, { count: 5, cap: 420 })
    })
  },
  // The readiness count moved: flicks rise and a ring climbs when it improved, dust and shards sink and a ring implodes when it slipped.
  'readiness-change'(t) {
    const up = t.options.dir !== 'down'
    const colour = up ? t.accent : t.danger
    for (let i = 0; i < t.n(6); i++) {
      const over = { gravity: up ? -0.0004 : 0.0005, vx: random(-0.06, 0.06), vy: up ? random(-0.12, -0.04) : random(0.02, 0.1), life: 340 }
      if (t.wanderer) t.stroke(t.x, t.y, colour, 0.1, 0.2, { ...over, size: random(5, 8) })
      else t.shard(t.x, t.y, colour, 0.1, 0.2, { ...over, size: random(2, 5) })
    }
    t.ring(t.x, t.y, colour, up ? 4 : 18, up ? 26 : -14, t.lf(280, 520))
  },
  // An empty state appears: a faint ring ripples out with dust settling (Wanderer) or a scan line passing down the panel (Duelist). Quiet on purpose.
  'empty-appear'(t) {
    t.ring(t.x, t.y - 10, t.accent, 14, 50, t.lf(520, 900)).lw = t.wanderer ? 3.5 : 2
    if (t.wanderer) {
      for (let i = 0; i < t.n(5); i++) t.puff(t.x + random(-40, 40), t.y - 30, t.dust, { vy: 0.03, vx: 0, gravity: 0, life: 520 }, 800)
    } else {
      t.scanline(t.x, t.rect.top + 6, t.w, { life: 240 })
    }
  },
  // The first time in this browser: rings spread out from the workspace, a boot-up of scan lines runs down the window (Duelist), bits burst and petals or data shards fall.
  'first-welcome'(t) {
    for (let i = 0; i < 3; i++) after(t.ring(t.x, t.y, t.accent, 10, 120 + i * 80, t.lf(420, 800)), i * 90)
    if (!t.wanderer) {
      for (let i = 0; i < 8; i++) {
        t.scanline(window.innerWidth / 2, 20 + i * (window.innerHeight / 8), window.innerWidth, { delay: i * 40, life: 240 })
      }
    }
    t.bits(t.x, t.y, { count: 14, speed: [0.3, 0.6] })
    fall(t, t.n(14))
    t.brackets(t.x, t.y, t.w, t.h, 70)
  },
}

/** One chrome effect's particles at (x, y), already scaled to the level and Tune strength. */
export function chromeSpawn(kind: ChromeKind, x: number, y: number, scene: Scene): Particle[] {
  const t = toolkit(x, y, scene)
  ART[kind](t)
  return t.out
}
