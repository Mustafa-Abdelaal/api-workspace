/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 *
 * `boost.ts` turns an effect's `boost` data (registry.ts) into the extra shapes a level adds on
 * top of it: rings, frames, brackets, speed lines, flashes, ink splashes and, at Anime opening
 * only, full-frame art, sweeps and the title card. The window-wide extras that are not particles
 * (screen shake, impact frame, chromatic split, freeze frame) come back as plain data for the
 * engine to run. Subtle is the identity: no boost key names it, so nothing is added there.
 */

import { particle, random, token, type EffectKind, type Particle, type World } from './kinds'
import { LEVEL_NUMBERS, boostOf, levelRank, type EffectOptions, type Level } from './registry'

/** The target's size in px; frames and brackets need it, a bare point has none. */
export interface TargetSize {
  w: number
  h: number
}

/** What a boosted effect does to the whole window. */
export interface BoostActions {
  /** Screen shake amplitude in px. */
  shakeAmp?: number
  impact?: boolean
  chroma?: boolean
  /** Freeze frame length in ms. */
  freeze?: number
  /** ms the shake, impact frame and chromatic split wait (the freeze frame starts at once). */
  delay?: number
}

const TITLE_LIFE = 1100
/** At most one title card per this many ms. */
const TITLE_GAP = 1500
let lastTitle = -Infinity

function at(level: Level, from: Level | undefined): boolean {
  return from !== undefined && levelRank(level) >= levelRank(from)
}

/** The window-wide extras `kind` asks for at `level`. */
export function boostActions(
  kind: EffectKind,
  world: World,
  level: Level,
  strength: number,
  options: EffectOptions = {},
): BoostActions {
  const spec = boostOf(kind, options)
  const actions: BoostActions = {}
  if (at(level, spec.shake)) actions.shakeAmp = LEVEL_NUMBERS[level].amp * (spec.shakeK ?? 1) * strength
  if (at(level, spec.impact)) actions.impact = true
  if (world === 'duelist' && at(level, spec.chroma)) actions.chroma = true
  if (level === 'anime' && spec.freeze) actions.freeze = spec.freeze
  if (spec.delay && (actions.shakeAmp || actions.impact || actions.chroma)) actions.delay = spec.delay
  return actions
}

/** The shapes `kind` adds at `level`, centred on (x, y); `size` is the target's size when it has one. */
export function boostParticles(
  kind: EffectKind,
  world: World,
  x: number,
  y: number,
  size: TargetSize | undefined,
  level: Level,
  strength: number,
  options: EffectOptions = {},
): Particle[] {
  const spec = boostOf(kind, options)
  const numbers = LEVEL_NUMBERS[level]
  const wanderer = world === 'wanderer'
  const hold = wanderer ? 40 : 0
  const accent = token('--primary', wanderer ? '#C2410C' : '#63E6FF')
  const colour = spec.colour ?? (spec.danger ? token('--destructive', wanderer ? '#B91C1C' : '#F87171') : accent)
  const ink = wanderer ? token('--foreground', '#1C140D') : token('--d-text', '#EAF6FF')
  const background = token('--background', ink)
  const trim = wanderer ? token('--w-line', '#C98A4A') : token('--d-gold', '#E8C468')
  const glow = wanderer ? undefined : colour
  const kSize = numbers.size * (0.6 + 0.4 * strength)
  const life = (ms: number, cap = Infinity) => Math.min(ms * numbers.life * (0.7 + 0.3 * strength), cap)
  const out: Particle[] = []
  const add = (shape: Particle['shape'], px: number, py: number, fill: string, over: Partial<Particle>) =>
    out.push(particle(shape, px, py, fill, hold, { seed: random(0, 10), ...over }))
  const burst = (speedMin: number, speedMax: number) => {
    const angle = random(0, Math.PI * 2)
    const speed = random(speedMin, speedMax) * numbers.speed
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle }
  }
  const ring = (rx: number, ry: number, fill: string, r: number, grow: number, ms: number, lw: number) =>
    add('ring', rx, ry, fill, { size: r, grow: grow * kSize, life: ms, lw, glow: wanderer ? undefined : fill, angle: random(-0.2, 0.2) })
  const speedLines = (count: number, r0: number, r1: number, ms: number, alpha: number) => {
    for (let i = 0; i < count; i++) {
      add('speedline', x, y, wanderer ? ink : accent, {
        angle: (i / count) * Math.PI * 2 + random(-0.12, 0.12),
        r0: r0 + random(0, 14),
        r1: r1 * random(0.7, 1.25),
        life: ms,
        lw: wanderer ? random(1.5, 3) : random(1, 1.8),
        wedge: wanderer,
        alpha,
      })
    }
  }
  const slash = (x0: number, y0: number, x1: number, y1: number, width: number, fill: string, ms: number, alpha: number, bend = 0) =>
    add('slash', x0, y0, fill, { x1, y1, size: width * Math.sqrt(kSize), life: ms, glow, alpha, bend })
  const flash = (a0: number | undefined, ms: number) =>
    add('flash', 0, 0, wanderer ? '#FFF6E6' : '#CFF6FF', { a0, w: 0, h: 0, life: ms })

  if (at(level, spec.ring)) ring(x, y, colour, 8, spec.ringGrow ?? 34, life(320, 700), wanderer ? 3 : 2)
  if (size && size.w > 0 && at(level, spec.frame)) {
    add('frame', x, y, colour, { w: size.w, h: size.h, grow: 9 * Math.sqrt(kSize), life: life(300, 600), lw: 2, glow, angle: random(-0.012, 0.012) })
  }
  if (size && size.w > 0 && at(level, spec.brackets)) {
    add('brackets', x, y, colour, { w: size.w, h: size.h, grow: 18 * Math.sqrt(kSize), life: life(300, 600), lw: 2, glow })
  }
  if (at(level, spec.speed)) speedLines(levelRank(level) >= 3 ? 16 : 10, 18, spec.speedR ?? 110, life(220, 520), 0.8)
  if (at(level, spec.flash)) flash(levelRank(level) >= 3 ? undefined : wanderer ? 0.2 : 0.12, 150)
  if (at(level, spec.splash)) {
    if (wanderer) {
      for (let i = 0; i < 8; i++) {
        add('puff', x, y, ink, { ...burst(0.1, 0.28), gravity: 0.00015, life: life(420, 640), size: random(5, 11) * kSize, growth: 7 * kSize })
      }
      for (let i = 0; i < 6; i++) {
        const dir = burst(0.35, 0.6)
        add('stroke', x, y, ink, { ...dir, vx: dir.vx * 1.6, vy: dir.vy * 1.6, drag: 0.0035, size: random(14, 26) * kSize, lw: 3.5, life: life(280, 520) })
      }
    } else {
      for (let i = 0; i < 10; i++) {
        const dir = burst(0.4, 0.8)
        add('shard', x, y, colour, { ...dir, vx: dir.vx * 1.6, vy: dir.vy * 1.6, drag: 0.0035, size: random(5, 9) * kSize, life: life(300, 620) })
      }
      ring(x, y, trim, 10, 80, life(320, 700), 2)
    }
  }
  if (spec.text && at(level, spec.letter)) {
    const scale = numbers.letter * (0.6 + 0.4 * strength) / 20
    const above = y - 30 * scale
    add('text', Math.min(Math.max(x + 8, 72 * scale), window.innerWidth - 72 * scale), above < 28 * scale ? y + 48 * scale : above, ink, {
      life: life(380, 760),
      size: 20 * scale,
      text: spec.text,
      angle: wanderer ? -0.14 : 0,
      outline: wanderer ? background : undefined,
      glow: wanderer ? undefined : accent,
      jitter: wanderer ? 0.8 : undefined,
    })
  }

  // The level extras above wait for a delayed burst; a negative age is a start delay.
  if (spec.delay) for (const extra of out) extra.age = -spec.delay

  // Anime opening only: the rare big moments.
  if (level !== 'anime') return out
  const width = window.innerWidth
  const height = window.innerHeight
  if (spec.art) {
    for (let i = 0; i < 3; i++) {
      if (wanderer) slash(-60, height * (0.05 + i * 0.3), width + 60, height * (0.55 + i * 0.3), 46 - i * 8, ink, 560, 0.88, 0.06)
      else slash(width + 60, height * (0.05 + i * 0.3), -60, height * (0.6 + i * 0.28), 9 - i * 2, i === 1 ? trim : colour, 560, 1)
    }
    if (wanderer) {
      speedLines(32, 70, 1300, 640, 0.9)
    } else {
      ring(x, y, colour, 20, 700, 700, 2)
      for (let i = 0; i < 18; i++) {
        add('bar', random(0, width * 0.2), random(0, height), ['#ff2d6f', '#00e5ff', accent][i % 3], {
          w: random(width * 0.15, width * 0.8), h: random(1.5, 5), life: random(168, 476), alpha: 0.7,
        })
      }
      speedLines(24, 90, 1300, 620, 0.7)
    }
    // WCAG 2.3.1 (plan section 5): a full-window flash lasts at most 150 ms.
    flash(wanderer ? 0.45 : 0.3, 150)
  }
  if (spec.sweep) {
    for (let i = 0; i < 6; i++) {
      const row = height * (0.1 + i * 0.16)
      slash(-40, row, width + 40, row - 40, wanderer ? 12 : 3.2, wanderer && i % 2 ? ink : colour, 700, 0.75)
    }
  }
  const now = performance.now()
  if (spec.title && now - lastTitle >= TITLE_GAP) {
    lastTitle = now
    add('title', 0, 0, background, { life: TITLE_LIFE, text: spec.title[0], sub: spec.title[1], outline: ink, glow: accent })
  }
  return out
}

/** Forgets the last title card, so a fresh run starts clean (tests, teardown). */
export function resetBoost(): void {
  lastTitle = -Infinity
}
