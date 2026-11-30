/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 *
 * `kinds.ts` decides what one effect kind looks like in each world: a handful of particles
 * spawned at a point, drawn analytically from their age by `engine.ts`.
 */

import { LEVEL_NUMBERS, type EffectKind, type Level } from './registry'

export type World = 'wanderer' | 'duelist'

export type Shape =
  | 'puff'
  | 'stroke'
  | 'shard'
  | 'spark'
  | 'scan'
  | 'text'
  | 'ring'
  | 'frame'
  | 'brackets'
  | 'slash'
  | 'speedline'
  | 'flash'
  | 'bar'
  | 'title'
  | 'letterbox'

export type { EffectKind }

export interface Particle {
  /** Start point, in viewport px. */
  x0: number
  y0: number
  /** Velocity, px per ms. */
  vx: number
  vy: number
  /** px per ms²; a negative value floats a puff upward. */
  gravity: number
  /** ms lived so far; a negative age is a start delay (the particle is not drawn until it reaches 0). */
  age: number
  life: number
  /** Starting radius (puff), half-length (stroke), triangle length (shard) or dot radius (spark). */
  size: number
  /** Radians: a shard's heading, the Wanderer lettering's tilt. */
  angle: number
  colour: string
  shape: Shape
  /** ms per drawn step — 40 draws Wanderer "on twos", 0 is smooth (Duelist). */
  hold: number
  text?: string
  /** Wanderer lettering only: the `--background` outline drawn under the ink. */
  outline?: string
  /** Duelist lettering only: the accent glow behind the ink. */
  glow?: string
  /**
   * Optional fields below are used by the Bold-and-up shapes only; the shipped nine never set
   * them, so Subtle draws exactly as before.
   */
  /** Burst drag (1/ms): position follows (1 − e^(−drag·t)) / drag instead of t. */
  drag?: number
  /** Multiplies the drawn alpha (default 1). */
  alpha?: number
  /** Puff: how far its radius grows over its life (default 7). */
  growth?: number
  /** Ring: radius gained over its life; frame/brackets: padding gained or lost. */
  grow?: number
  /** Stroke/line width. */
  lw?: number
  /** Ring: a round (not hexagonal) glowing ring. */
  round?: boolean
  /** Frame, brackets, bar, flash: width and height of the rect (flash with w 0 = full frame). */
  w?: number
  h?: number
  /** Frame: seeds the Wanderer's hand-drawn wobble. */
  seed?: number
  /** Slash: end point, and how far its middle bends away from the straight line. */
  x1?: number
  y1?: number
  bend?: number
  /** Speed line: inner and outer radius; `wedge` draws the Wanderer ink wedge. */
  r0?: number
  r1?: number
  wedge?: boolean
  /** Lettering: the anchor shifts by up to this many px each held frame. */
  jitter?: number
  /** Flash: peak alpha. */
  a0?: number
  /** Title card: the English subtitle under the kanji in `text`. */
  sub?: string
}

interface WandererPalette {
  accent: string
  danger: string
  ink: string
  dust: string
  deepDust: string
  background: string
}

interface DuelistPalette {
  accent: string
  danger: string
  ink: string
  trim: string
}

/**
 * Only the run results and the theme switch letter (DESIGN.md "Anime effects"): Send, Save,
 * charge, toast and tick fire many times an hour, so they stay silent.
 */
const SOUND: Partial<Record<EffectKind, string>> = {
  'run-pass': 'ズバッ!',
  'run-fail': 'ガシャン!',
  theme: 'シュン!',
}

const LETTERING_LIFE = 380
/** Lettering's baseline sits this far above the target's centre, clear of its label. */
const LETTERING_RISE = 30
/** Below this baseline the popped (26 px) lettering would leave the top of the window... */
const LETTERING_TOP = 28
/** ...so it drops this far below the target's centre instead (the top bar's account menu). */
const LETTERING_DROP = 48
/** Lettering's centre keeps this far from the window's sides: half the widest popped sound. */
const LETTERING_EDGE = 72
/** Failure bursts draw longer strokes and bigger shards than the matching success. */
const HEAVY_STROKE: [number, number] = [8, 13]
const HEAVY_SHARD: [number, number] = [4, 8]
/** A toast's dust kicks up at its lower edge, not over its text; Duelist scans frame it. */
const TOAST_BASE = 16
const TOAST_SCAN = 20
/** `run-charge` gathers from this radius onto its target over this life (power gathering). */
const CHARGE_RADIUS = 32
const CHARGE_LIFE = 240
/** Wanderer draws on twos; Duelist is smooth. */
const WANDERER_HOLD = 40
const DUELIST_HOLD = 0

/** The world the app is drawn in right now; the store toggles the `dark` class on `<html>`. */
export function currentWorld(): World {
  return document.documentElement.classList.contains('dark') ? 'duelist' : 'wanderer'
}

export function token(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

function wandererPalette(): WandererPalette {
  const ink = token('--foreground', '#1C140D')
  return {
    accent: token('--primary', '#C2410C'),
    danger: token('--destructive', '#B91C1C'),
    ink,
    dust: token('--w-line', '#C98A4A'),
    deepDust: token('--w-dune-near', '#A85F33'),
    background: token('--background', ink),
  }
}

function duelistPalette(): DuelistPalette {
  return {
    accent: token('--primary', '#63E6FF'),
    danger: token('--destructive', '#F87171'),
    ink: token('--d-text', '#EAF6FF'),
    trim: token('--d-gold', '#E8C468'),
  }
}

export function random(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function heading(speedMin: number, speedMax: number): Pick<Particle, 'vx' | 'vy' | 'angle'> {
  const angle = random(0, Math.PI * 2)
  const speed = random(speedMin, speedMax)
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle }
}

export function particle(
  shape: Shape,
  x: number,
  y: number,
  colour: string,
  hold: number,
  overrides: Partial<Particle>,
): Particle {
  return {
    x0: x,
    y0: y,
    vx: 0,
    vy: 0,
    gravity: 0,
    age: 0,
    life: 300,
    size: 3,
    angle: 0,
    colour,
    shape,
    hold,
    ...overrides,
  }
}

function lettering(
  kind: EffectKind,
  x: number,
  y: number,
  ink: string,
  hold: number,
  extra: Pick<Particle, 'angle' | 'outline' | 'glow'>,
): Particle {
  const above = y - LETTERING_RISE
  const left = Math.min(Math.max(x + 8, LETTERING_EDGE), window.innerWidth - LETTERING_EDGE)
  return particle('text', left, above < LETTERING_TOP ? y + LETTERING_DROP : above, ink, hold, {
    life: LETTERING_LIFE,
    size: 20,
    text: SOUND[kind],
    ...extra,
  })
}

/**
 * A particle that starts `radius` px out from (x, y) and lands exactly on it at the end of its
 * `life`: the inward-pointing counterpart of `heading()`.
 */
function converge(
  shape: Shape,
  x: number,
  y: number,
  colour: string,
  hold: number,
  radius: number,
  life: number,
): Particle {
  const angle = random(0, Math.PI * 2)
  return particle(shape, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, colour, hold, {
    vx: (-Math.cos(angle) * radius) / life,
    vy: (-Math.sin(angle) * radius) / life,
    angle: angle + Math.PI,
    life,
    size: random(4, 7),
  })
}

/** `fx-power-up` gathers from this radius over this life, then bursts this long after it starts. */
const POWER_GATHER_RADIUS = 70
const POWER_GATHER_LIFE = 300
const POWER_BURST_DELAY = 300
/** The power-up's second ring starts this much after the first. */
const POWER_RING_GAP = 60

/** One of the power-up's two bursting rings: starts `gap` ms after the burst and grows by `grow` px. */
function powerRing(
  x: number,
  y: number,
  colour: string,
  hold: number,
  grow: number,
  gap: number,
  lw: number,
): Particle {
  return particle('ring', x, y, colour, hold, {
    size: 8,
    grow,
    life: 340,
    lw,
    age: -(POWER_BURST_DELAY + gap),
    glow: hold === 0 ? colour : undefined,
    angle: random(-0.2, 0.2),
  })
}

function wandererSpawn(
  kind: EffectKind,
  palette: WandererPalette,
  x: number,
  y: number,
): Particle[] {
  const hold = WANDERER_HOLD
  const particles: Particle[] = []
  const add = (count: number, make: (index: number) => Particle) => {
    for (let i = 0; i < count; i++) particles.push(make(i))
  }
  const puff = (colour: string, extra: Partial<Particle> = {}) =>
    particle('puff', x, y, colour, hold, {
      ...heading(0.05, 0.12),
      gravity: -0.0002,
      life: 380,
      ...extra,
    })
  const stroke = (
    colour: string,
    speedMin: number,
    speedMax: number,
    extra: Partial<Particle> = {},
  ) =>
    particle('stroke', x, y, colour, hold, {
      ...heading(speedMin, speedMax),
      size: random(6, 10),
      ...extra,
    })

  if (kind === 'send-ok') {
    add(10, () => stroke(palette.accent, 0.2, 0.4))
    add(8, () => puff(palette.dust))
  } else if (kind === 'send-fail') {
    add(14, () => stroke(palette.danger, 0.3, 0.5, { size: random(...HEAVY_STROKE) }))
    add(10, () => puff(palette.deepDust))
  } else if (kind === 'run-pass') {
    add(14, () => stroke(palette.accent, 0.25, 0.45))
    add(10, () => puff(palette.dust))
  } else if (kind === 'run-fail') {
    add(16, () => stroke(palette.danger, 0.3, 0.55, { size: random(...HEAVY_STROKE) }))
    add(12, () => puff(palette.deepDust))
  } else if (kind === 'run-charge') {
    add(8, () => converge('stroke', x, y, palette.dust, hold, CHARGE_RADIUS, CHARGE_LIFE))
  } else if (kind === 'toast') {
    add(6, () =>
      puff(palette.deepDust, {
        y0: y + TOAST_BASE,
        vx: random(0.06, 0.12) * (Math.random() < 0.5 ? -1 : 1),
        vy: random(-0.02, 0),
        gravity: -0.0001,
        life: 320,
      }),
    )
  } else if (kind === 'tick') {
    add(4, () => stroke(palette.accent, 0.12, 0.2, { size: random(4, 6), life: 220 }))
    add(1, () => puff(palette.dust))
  } else if (kind === 'theme') {
    add(12, () => puff(palette.dust))
    add(8, () => stroke(palette.accent, 0.2, 0.4))
  } else if (kind === 'fx-power-up') {
    // Dust and ink gather onto the control, then burst with two rings.
    add(14, () => converge('stroke', x, y, palette.dust, hold, POWER_GATHER_RADIUS, POWER_GATHER_LIFE))
    add(16, () => stroke(palette.accent, 0.3, 0.55, { age: -POWER_BURST_DELAY }))
    particles.push(powerRing(x, y, palette.accent, hold, 50, 0, 3))
    particles.push(powerRing(x, y, palette.ink, hold, 110, POWER_RING_GAP, 3))
  } else {
    add(6, () => puff(palette.dust))
    add(4, () => stroke(palette.accent, 0.15, 0.25))
  }

  if (SOUND[kind]) {
    particles.push(
      lettering(kind, x, y, palette.ink, hold, { angle: -0.14, outline: palette.background }),
    )
  }
  return particles
}

function duelistSpawn(kind: EffectKind, palette: DuelistPalette, x: number, y: number): Particle[] {
  const hold = DUELIST_HOLD
  const particles: Particle[] = []
  const add = (count: number, make: (index: number) => Particle) => {
    for (let i = 0; i < count; i++) particles.push(make(i))
  }
  const shard = (
    colour: string,
    speedMin: number,
    speedMax: number,
    extra: Partial<Particle> = {},
  ) =>
    particle('shard', x, y, colour, hold, {
      ...heading(speedMin, speedMax),
      size: random(3, 6),
      ...extra,
    })
  const spark = (extra: Partial<Particle> = {}) =>
    particle('spark', x, y, palette.trim, hold, {
      ...heading(0.1, 0.3),
      life: 260,
      size: random(1.5, 2.5),
      ...extra,
    })

  if (kind === 'send-ok') {
    add(14, () => shard(palette.accent, 0.25, 0.45))
    add(8, () => spark())
  } else if (kind === 'send-fail') {
    add(20, () => shard(palette.danger, 0.35, 0.55, { size: random(...HEAVY_SHARD) }))
    add(4, (index) =>
      particle('scan', x, y, palette.accent, hold, {
        y0: y + (index % 2 === 0 ? 16 : -16),
        life: 160,
        size: 140,
      }),
    )
  } else if (kind === 'run-pass') {
    add(16, () => shard(palette.accent, 0.25, 0.45))
    add(10, () => spark())
  } else if (kind === 'run-fail') {
    add(24, () => shard(palette.danger, 0.35, 0.55, { size: random(...HEAVY_SHARD) }))
    add(4, (index) =>
      particle('scan', x, y, palette.accent, hold, {
        y0: y + (index % 2 === 0 ? 16 : -16),
        life: 160,
        size: 140,
      }),
    )
  } else if (kind === 'run-charge') {
    add(8, () => converge('shard', x, y, palette.accent, hold, CHARGE_RADIUS, CHARGE_LIFE))
  } else if (kind === 'toast') {
    add(2, (index) =>
      particle('scan', x, y, palette.accent, hold, {
        y0: y + (index === 0 ? TOAST_SCAN : -TOAST_SCAN),
        life: 160,
        size: 90,
      }),
    )
    add(4, () => spark({ life: 220 }))
  } else if (kind === 'tick') {
    add(4, () => shard(palette.accent, 0.12, 0.2, { size: random(2, 4), life: 220 }))
    add(1, () => spark())
  } else if (kind === 'theme') {
    add(3, (index) =>
      particle('scan', x, y, palette.accent, hold, {
        y0: y + (index - 1) * 24,
        life: 200,
        size: 220,
      }),
    )
    add(10, () => shard(palette.accent, 0.2, 0.4))
    add(6, () => spark())
  } else if (kind === 'fx-power-up') {
    // Cyan shards gather onto the control, then burst with two rings and a window-wide scan line.
    add(14, () => converge('shard', x, y, palette.accent, hold, POWER_GATHER_RADIUS, POWER_GATHER_LIFE))
    add(16, () => shard(palette.accent, 0.3, 0.55, { age: -POWER_BURST_DELAY }))
    particles.push(powerRing(x, y, palette.accent, hold, 50, 0, 2))
    particles.push(powerRing(x, y, palette.trim, hold, 110, POWER_RING_GAP, 2))
    particles.push(
      particle('scan', window.innerWidth / 2, y, palette.accent, hold, {
        life: 260,
        size: window.innerWidth,
        age: -POWER_BURST_DELAY,
      }),
    )
  } else {
    add(8, () => shard(palette.accent, 0.15, 0.3))
    add(6, () => spark())
  }

  if (SOUND[kind]) {
    particles.push(lettering(kind, x, y, palette.ink, hold, { angle: 0, glow: palette.accent }))
  }
  return particles
}

/** One kind's particles for one world, at viewport point (x, y). Reads its own palette. */
export function spawn(kind: EffectKind, world: World, x: number, y: number): Particle[] {
  return world === 'wanderer'
    ? wandererSpawn(kind, wandererPalette(), x, y)
    : duelistSpawn(kind, duelistPalette(), x, y)
}

/** Bold and Go crazy effects run up to about this long (ms); only Anime opening may run longer. */
const LIFE_CEILING = 700
/** Burst drag and the extra start speed that goes with it, from Bold up (docs/plans/SAKUGA-FX-2.md 4.2). */
const DRAG = 0.003
const DRAG_SPEED = 1.5
const DRAGGED: ReadonlySet<Shape> = new Set(['stroke', 'shard', 'spark'])
/** The Wanderer's lettering shifts by up to this many px each held frame from Bold up. */
const LETTERING_JITTER = 0.8

/** `count` of `items`, spread evenly so a thinned burst keeps every kind of particle. */
function evenly<T>(items: T[], count: number): T[] {
  if (count >= items.length) return items
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)])
}

/**
 * One kind's particles at `level` and Tune `strength` (0–1.5): the level's count, size, life
 * and speed multipliers, then the strength on top (section 4.3). Subtle at strength 1 returns
 * exactly what `spawn` makes, so the shipped nine are unchanged. `run-charge` keeps its life and
 * speed, because its particles must land on the target at the end of their life.
 */
export function spawnScaled(
  kind: EffectKind,
  world: World,
  x: number,
  y: number,
  level: Level = 'subtle',
  strength = 1,
): Particle[] {
  const numbers = LEVEL_NUMBERS[level]
  if (level === 'subtle' && strength === 1) return spawn(kind, world, x, y)

  const out: Particle[] = []
  let remaining = numbers.count * strength
  for (let first = true; remaining > 0.001; first = false, remaining -= 1) {
    const batch = spawn(kind, world, x, y)
    // Lettering, rings and delayed scan lines are drawn once however many batches the level asks for.
    const once = (particle: Particle) =>
      particle.shape === 'text' || particle.shape === 'ring' || (particle.shape === 'scan' && particle.age < 0)
    const body = batch.filter((particle) => !once(particle))
    if (first) out.push(...batch.filter(once))
    out.push(...(remaining >= 1 ? body : evenly(body, Math.round(body.length * remaining))))
  }

  const size = numbers.size * (0.6 + 0.4 * strength)
  const life = numbers.life * (0.7 + 0.3 * strength)
  const letter = numbers.letter * (0.6 + 0.4 * strength)
  for (const particle of out) {
    if (particle.shape === 'text') {
      particle.size = letter
      if (world === 'wanderer' && level !== 'subtle') particle.jitter = LETTERING_JITTER
    } else {
      particle.size *= size
    }
    // The charge and the power-up's gatherers (no start delay) must land on the target at the end of their life.
    if (kind === 'run-charge' || (kind === 'fx-power-up' && particle.age === 0)) continue
    particle.life = Math.min(particle.life * life, Math.max(particle.life, level === 'anime' ? Infinity : LIFE_CEILING))
    particle.vx *= numbers.speed
    particle.vy *= numbers.speed
    if (level !== 'subtle' && DRAGGED.has(particle.shape)) {
      particle.vx *= DRAG_SPEED
      particle.vy *= DRAG_SPEED
      particle.drag = DRAG
    }
  }
  return out
}
