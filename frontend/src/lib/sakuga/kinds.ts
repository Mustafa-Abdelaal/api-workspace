/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 *
 * `kinds.ts` decides what one effect kind looks like in each world: a handful of particles
 * spawned at a point, drawn analytically from their age by `engine.ts`.
 */

export type World = 'wanderer' | 'duelist'

export type Shape = 'puff' | 'stroke' | 'shard' | 'spark' | 'scan' | 'text'

export type EffectKind = 'send-ok' | 'send-fail' | 'save'

export interface Particle {
  /** Start point, in viewport px. */
  x0: number
  y0: number
  /** Velocity, px per ms. */
  vx: number
  vy: number
  /** px per ms²; a negative value floats a puff upward. */
  gravity: number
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

const SOUND: Record<EffectKind, string> = {
  'send-ok': 'ドン!',
  'send-fail': 'バキッ!',
  save: 'カチッ',
}

const LETTERING_LIFE = 380
/** Wanderer draws on twos; Duelist is smooth. */
const WANDERER_HOLD = 40
const DUELIST_HOLD = 0

/** The world the app is drawn in right now; the store toggles the `dark` class on `<html>`. */
export function currentWorld(): World {
  return document.documentElement.classList.contains('dark') ? 'duelist' : 'wanderer'
}

function token(name: string, fallback: string): string {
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

function random(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function heading(speedMin: number, speedMax: number): Pick<Particle, 'vx' | 'vy' | 'angle'> {
  const angle = random(0, Math.PI * 2)
  const speed = random(speedMin, speedMax)
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle }
}

function particle(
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
  return particle('text', x + 8, y - 30, ink, hold, {
    life: LETTERING_LIFE,
    size: 20,
    text: SOUND[kind],
    ...extra,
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
  const puff = (colour: string) =>
    particle('puff', x, y, colour, hold, {
      ...heading(0.05, 0.12),
      gravity: -0.0002,
      life: 380,
    })
  const stroke = (colour: string, speedMin: number, speedMax: number) =>
    particle('stroke', x, y, colour, hold, { ...heading(speedMin, speedMax), size: random(6, 10) })

  if (kind === 'send-ok') {
    add(10, () => stroke(palette.accent, 0.2, 0.4))
    add(8, () => puff(palette.dust))
  } else if (kind === 'send-fail') {
    add(14, () => stroke(palette.danger, 0.3, 0.5))
    add(10, () => puff(palette.deepDust))
  } else {
    add(6, () => puff(palette.dust))
    add(4, () => stroke(palette.accent, 0.15, 0.25))
  }

  particles.push(
    lettering(kind, x, y, palette.ink, hold, { angle: -0.14, outline: palette.background }),
  )
  return particles
}

function duelistSpawn(kind: EffectKind, palette: DuelistPalette, x: number, y: number): Particle[] {
  const hold = DUELIST_HOLD
  const particles: Particle[] = []
  const add = (count: number, make: (index: number) => Particle) => {
    for (let i = 0; i < count; i++) particles.push(make(i))
  }
  const shard = (colour: string, speedMin: number, speedMax: number) =>
    particle('shard', x, y, colour, hold, { ...heading(speedMin, speedMax), size: random(3, 6) })
  const spark = () =>
    particle('spark', x, y, palette.trim, hold, {
      ...heading(0.1, 0.3),
      life: 260,
      size: random(1.5, 2.5),
    })

  if (kind === 'send-ok') {
    add(14, () => shard(palette.accent, 0.25, 0.45))
    add(8, spark)
  } else if (kind === 'send-fail') {
    add(16, () => shard(palette.danger, 0.35, 0.55))
    add(4, (index) =>
      particle('scan', x, y, palette.accent, hold, {
        y0: y + (index % 2 === 0 ? 16 : -16),
        life: 160,
        size: 140,
      }),
    )
  } else {
    add(8, () => shard(palette.accent, 0.15, 0.3))
    add(6, spark)
  }

  particles.push(lettering(kind, x, y, palette.ink, hold, { angle: 0, glow: palette.accent }))
  return particles
}

/** One kind's particles for one world, at viewport point (x, y). Reads its own palette. */
export function spawn(kind: EffectKind, world: World, x: number, y: number): Particle[] {
  return world === 'wanderer'
    ? wandererSpawn(kind, wandererPalette(), x, y)
    : duelistSpawn(kind, duelistPalette(), x, y)
}
