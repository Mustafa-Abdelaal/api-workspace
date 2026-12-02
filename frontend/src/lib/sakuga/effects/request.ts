/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ../LICENSE.
 *
 * The art of the Send, response and loading effects (docs/plans/SAKUGA-FX-2.md slice 4), ported
 * from the demo's `effects.js` / `effects2.js`. Each effect says what happens in both worlds; the
 * level's count, size, life and speed multipliers (section 4.3) and the Tune strength are applied
 * by the toolkit, so Bold, Go crazy and Anime opening need no extra code here. The level extras
 * (rings, frames, speed lines, lettering, shake) come from each effect's `boost` data instead.
 */

import { particle, random, token, type Particle, type Shape, type World } from '../kinds'
import { LEVEL_NUMBERS, levelRank, type EffectOptions, type Level } from '../registry'

export const REQUEST_KINDS = [
  'send-hover',
  'send-press',
  'response-slam',
  'response-glitch',
  'subtab-switch',
  'scroll-bump',
  'skeleton-in',
  'load-done',
] as const
export type RequestKind = (typeof REQUEST_KINDS)[number]

export function isRequestKind(kind: string): kind is RequestKind {
  return (REQUEST_KINDS as readonly string[]).includes(kind)
}

/** Where and how an effect plays. */
export interface Scene {
  world: World
  level: Level
  /** Tune strength, 0–1.5. */
  strength: number
  /** The target element's size; a bare point has none. */
  size?: { w: number; h: number }
  options: EffectOptions
}

const HEAVY_STROKE: [number, number] = [8, 13]
const HEAVY_SHARD: [number, number] = [4, 8]
/** From Bold up a burst flies out fast and settles (the plan's drag). */
const BURST_DRAG = 0.003
const BURST_SPEED = 1.5
const GLITCH_COLOURS = ['#ff2d6f', '#00e5ff']

type Extra = Partial<Particle> & { delay?: number }

export function toolkit(x: number, y: number, scene: Scene) {
  const { world, level, strength, options } = scene
  const numbers = LEVEL_NUMBERS[level]
  const wanderer = world === 'wanderer'
  const hold = wanderer ? 40 : 0
  const count = numbers.count * strength
  const grow = numbers.size * (0.6 + 0.4 * strength)
  const lifeK = numbers.life * (0.7 + 0.3 * strength)
  const burst = level !== 'subtle'
  const accent = token('--primary', wanderer ? '#C2410C' : '#63E6FF')
  const danger = token('--destructive', wanderer ? '#B91C1C' : '#F87171')
  const ink = wanderer ? token('--foreground', '#1C140D') : token('--d-text', '#EAF6FF')
  const dust = token('--w-line', '#C98A4A')
  const deep = wanderer ? token('--w-dune-near', '#A85F33') : token('--d-line', '#2B3E66')
  const trim = token('--d-gold', '#E8C468')
  const w = scene.size?.w ?? 0
  const h = scene.size?.h ?? 0
  const rect = { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 }
  const out: Particle[] = []

  const n = (value: number) => Math.max(1, Math.round(value * count))
  const sz = (value: number) => value * grow
  const lf = (ms: number, cap = Infinity) => Math.min(ms * lifeK, cap)
  const add = (shape: Shape, px: number, py: number, colour: string, over: Extra = {}) => {
    const { delay = 0, ...rest } = over
    const made = particle(shape, px, py, colour, hold, { seed: random(0, 10), ...rest, age: -delay })
    out.push(made)
    return made
  }
  const heading = (min: number, max: number) => {
    const angle = random(0, Math.PI * 2)
    const speed = random(min, max) * numbers.speed
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle }
  }
  const fly = (made: Particle, extra: Extra) => {
    if (burst && extra.vx === undefined) {
      made.vx *= BURST_SPEED
      made.vy *= BURST_SPEED
      made.drag = BURST_DRAG
    }
  }

  const puff = (px: number, py: number, colour: string, extra: Extra = {}, cap?: number) => {
    const base = { ...heading(0.05, 0.12), gravity: -0.0002, life: 380, ...extra }
    return add('puff', px, py, colour, { ...base, life: lf(base.life, cap), size: sz(extra.size ?? 3), growth: 7 * grow })
  }
  const stroke = (px: number, py: number, colour: string, min: number, max: number, extra: Extra = {}, cap?: number) => {
    const base = { ...heading(min, max), size: random(6, 10), ...extra }
    const made = add('stroke', px, py, colour, { ...base, size: sz(base.size), life: lf(extra.life ?? 300, cap) })
    fly(made, extra)
    return made
  }
  const shard = (px: number, py: number, colour: string, min: number, max: number, extra: Extra = {}, cap?: number) => {
    const base = { ...heading(min, max), size: random(3, 6), ...extra }
    const made = add('shard', px, py, colour, { ...base, size: sz(base.size), life: lf(extra.life ?? 300, cap) })
    fly(made, extra)
    return made
  }
  const spark = (px: number, py: number, colour: string, extra: Extra = {}, cap?: number) => {
    const base = { ...heading(0.1, 0.3), life: 260, size: random(1.5, 2.5), ...extra }
    return add('spark', px, py, colour, { ...base, size: sz(base.size), life: lf(base.life, cap) })
  }
  const scanline = (px: number, py: number, width: number, extra: Extra = {}) =>
    add('scan', px, py, accent, { ...extra, size: width, life: lf(extra.life ?? 160) })
  /** Starts `radius` px out and lands on (px, py) at the end of its life. */
  const converge = (px: number, py: number, colour: string, radius: number, ms: number, shape: Shape) => {
    const r = radius * grow
    const life = lf(ms)
    const angle = random(0, Math.PI * 2)
    return add(shape, px + Math.cos(angle) * r, py + Math.sin(angle) * r, colour, {
      vx: (-Math.cos(angle) * r) / life,
      vy: (-Math.sin(angle) * r) / life,
      angle: angle + Math.PI,
      life,
      size: sz(random(4, 7)),
    })
  }
  const ring = (px: number, py: number, colour: string, radius: number, gain: number, ms = lf(320, 700)) =>
    add('ring', px, py, colour, {
      size: radius,
      grow: gain * grow,
      life: ms,
      lw: wanderer ? 3 : 2,
      glow: wanderer ? undefined : colour,
      angle: random(-0.2, 0.2),
    })
  const frame = (px: number, py: number, fw: number, fh: number, colour: string, gain: number) =>
    add('frame', px, py, colour, {
      w: fw,
      h: fh,
      grow: gain * Math.sqrt(grow),
      life: lf(300, 600),
      lw: 2,
      glow: wanderer ? undefined : colour,
      angle: random(-0.012, 0.012),
    })
  /** Four corner marks closing in on a rect (HUD lock-on); a negative `gain` opens them out instead. */
  const brackets = (px: number, py: number, bw: number, bh: number, gain: number, colour = accent) =>
    add('brackets', px, py, colour, {
      w: bw,
      h: bh,
      grow: gain * Math.sqrt(grow),
      life: lf(300, 600),
      lw: 2,
      glow: wanderer ? undefined : colour,
    })
  const slash = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    over: { width?: number; colour?: string; ms?: number; alpha?: number; bend?: number; delay?: number } = {},
  ) => {
    const colour = over.colour ?? (wanderer ? ink : accent)
    return add('slash', x0, y0, colour, {
      x1,
      y1,
      size: (over.width ?? (wanderer ? 3.2 : 1.8)) * Math.sqrt(grow),
      life: over.ms ?? lf(260, 560),
      glow: wanderer ? undefined : colour,
      bend: over.bend ?? (wanderer ? random(-0.1, 0.1) : 0),
      alpha: over.alpha ?? 1,
      delay: over.delay,
    })
  }
  /** Glitch bars over a rect (Duelist). */
  const glitch = (cx: number, cy: number, gw: number, gh: number, bars: number) => {
    const crazy = level === 'crazy' || level === 'anime'
    for (let i = 0; i < bars; i++) {
      const bw = random(gw * 0.15, gw * 0.8)
      add('bar', cx - gw / 2 + random(0, gw - bw), cy - gh / 2 + random(0, gh), [...GLITCH_COLOURS, accent][i % 3], {
        w: bw,
        h: random(1.5, 5),
        life: random(120, 340) * (crazy ? 1.4 : 1),
        delay: random(0, 180),
        alpha: 0.7,
      })
    }
  }
  /** Hand-drawn static over a rect (Wanderer): scribbled ink fragments. */
  const scribble = (cx: number, cy: number, sw: number, sh: number, fragments: number) => {
    for (let i = 0; i < fragments; i++) {
      add('stroke', cx - sw / 2 + random(0, sw), cy - sh / 2 + random(0, sh), ink, {
        vx: random(-0.01, 0.01),
        vy: random(-0.01, 0.01),
        angle: random(-0.3, 0.3),
        size: random(8, 26),
        lw: random(1.5, 3),
        life: random(160, 380),
        delay: random(0, 160),
        alpha: 0.85,
      })
    }
  }
  /** The basic burst: strokes and dust (Wanderer) or shards and sparks (Duelist). */
  const bits = (
    px: number,
    py: number,
    o: { count: number; extra?: number; colour?: string; speed?: [number, number]; size?: [number, number]; cap?: number },
  ) => {
    const colour = o.colour ?? accent
    const [min, max] = o.speed ?? [0.2, 0.4]
    const extras = o.extra ?? Math.round(o.count * (wanderer ? 0.8 : 0.55))
    for (let i = 0; i < n(o.count); i++) {
      if (wanderer) stroke(px, py, colour, min, max, { size: o.size ? random(...o.size) : random(6, 10) }, o.cap)
      else shard(px, py, colour, min, max, { size: o.size ? random(...o.size) : random(3, 6) }, o.cap)
    }
    for (let i = 0; i < (extras > 0 ? n(extras) : 0); i++) {
      if (wanderer) puff(px, py, dust, {}, o.cap)
      else spark(px, py, trim, {}, o.cap)
    }
  }

  return {
    out, options, wanderer, accent, danger, dust, deep, trim, ink, x, y, w, h, rect,
    /** The level's lettering size (px), scaled by the Tune strength. */
    letter: numbers.letter * (0.6 + 0.4 * strength),
    /** The page colour, outlining ink lettering. */
    background: token('--background', ink),
    /** 0 at Subtle, 1 at Bold, 2 at Go crazy, 3 at Anime opening (the demo's `lvl`). */
    lvl: levelRank(level) - 1,
    n, lf, add, puff, stroke, shard, spark, scanline, converge, ring, frame, brackets, slash, glitch, scribble, bits,
  }
}

export type Toolkit = ReturnType<typeof toolkit>

const ART: Record<RequestKind, (t: Toolkit) => void> = {
  // The pointer enters Send: dust or cyan shards gather onto the button.
  'send-hover'(t) {
    for (let i = 0; i < t.n(6); i++) t.converge(t.x, t.y, t.wanderer ? t.dust : t.accent, 36, 260, t.wanderer ? 'stroke' : 'shard')
  },
  // Pressing Send: a ring puffs out and a few bits pop (the button itself squashes through `pop`).
  'send-press'(t) {
    t.ring(t.x, t.y, t.wanderer ? t.dust : t.accent, 6, 26, t.lf(260, 500))
    t.bits(t.x, t.y, { count: 4, extra: 0, cap: 360 })
  },
  // The status line of a new response lands, coloured and weighted by the status.
  'response-slam'(t) {
    const status = t.options.status ?? 200
    const failed = status >= 500
    const heavy = status >= 400
    const colour = failed ? t.danger : heavy ? '#eab308' : status >= 300 ? '#3b82f6' : t.accent
    if (status >= 300 && status < 400) {
      t.slash(t.rect.left, t.y, t.rect.right, t.y, { colour, width: t.wanderer ? 5 : 2.2 })
      t.bits(t.x, t.y, { count: 6, colour })
    } else {
      t.bits(t.x, t.y, {
        count: failed ? 20 : heavy ? 15 : 10,
        colour,
        speed: heavy ? [0.35, 0.55] : [0.25, 0.45],
        size: heavy ? (t.wanderer ? HEAVY_STROKE : HEAVY_SHARD) : undefined,
      })
      if (t.w > 0) t.frame(t.x, t.y, t.w, t.h, colour, heavy ? 14 : 8)
    }
    t.ring(t.x, t.y, colour, 8, heavy ? 60 : 38)
    if (heavy && !t.wanderer) {
      for (let i = 0; i < 4; i++) t.scanline(t.x, t.y + (i % 2 ? 14 : -14), 160, { life: 180 })
    }
  },
  // The request never got an answer: static over the response panel (the panel shakes through `shakeTarget`).
  'response-glitch'(t) {
    const fragments = t.n(14)
    if (t.wanderer) {
      t.scribble(t.x, t.y, t.w, t.h, fragments)
      for (let i = 0; i < t.n(4); i++) {
        t.puff(t.x + random(-t.w / 3, t.w / 3), t.y + random(-t.h / 4, t.h / 4), t.ink, { life: 300, size: 5 })
      }
    } else {
      t.glitch(t.x, t.y, t.w, t.h, fragments)
      for (let i = 0; i < 4; i++) t.scanline(t.x, t.rect.top + random(0, t.h), t.w, { life: 200, delay: random(0, 200) })
    }
  },
  // A response tab changes: a swipe under the strip, from the old tab to the new one.
  'subtab-switch'(t) {
    const from = t.options.from?.getBoundingClientRect()
    const y = t.rect.bottom - 1
    const startX = from ? from.left + from.width / 2 : t.rect.left - 20
    t.slash(startX, y, t.x, y, { width: t.wanderer ? 3 : 1.8 })
    t.bits(t.x, y - 2, { count: 3, extra: 0, cap: 320 })
  },
  // The wheel hit the end of a scrolling area: dust rises (Wanderer) or sparks bounce off a scan line (Duelist).
  'scroll-bump'(t) {
    const top = t.options.edge === 'top'
    const y = top ? t.rect.top + 1 : t.rect.bottom - 1
    if (t.wanderer) {
      const puffs = t.n(6)
      for (let i = 0; i < puffs; i++) {
        t.puff(t.rect.left + (t.w * (i + 0.5)) / puffs, y, t.dust, { vx: 0, vy: top ? 0.05 : -0.05, life: 320 }, 460)
      }
    } else {
      t.scanline(t.x, y, t.w, { life: 220 })
      for (let i = 0; i < t.n(4); i++) {
        t.spark(t.rect.left + random(0, t.w), y, t.trim, { vx: random(-0.05, 0.05), vy: top ? 0.15 : -0.15, life: 260 }, 400)
      }
    }
  },
  // A request is waiting: quick ink hatching (Wanderer) or a scan line sweeping down twice (Duelist).
  'skeleton-in'(t) {
    const { left, right, top, bottom } = t.rect
    if (t.wanderer) {
      const step = (bottom - top - 60) / 4
      for (let i = 0; i < 5; i++) {
        t.slash(left + 20, top + 40 + i * step, right - 40 - random(0, 120), top + 36 + i * step, {
          width: 2, alpha: 0.5, delay: i * 45, ms: t.lf(240, 420),
        })
      }
    } else {
      for (let i = 0; i < 2; i++) t.slash(left, top + 30, right, top + 36, { width: 1.4, delay: i * 220, ms: 420 })
    }
  },
  // The response replaces the wait: a wipe down the panel, with dust (Wanderer) or sparks along the edge (Duelist).
  'load-done'(t) {
    const { left, right, top, bottom } = t.rect
    t.slash(left + 20, top + 40, left + 40, bottom - 10, {
      width: t.wanderer ? 30 : 4, alpha: t.wanderer ? 0.25 : 0.7, ms: t.lf(320, 620), bend: 0,
    })
    if (t.wanderer) {
      for (let i = 0; i < t.n(4); i++) t.puff(left + random(20, Math.max(21, t.w - 20)), top + 40, t.dust, { life: 360 }, 560)
    } else {
      for (let i = 0; i < t.n(5); i++) t.spark(right - 8, top + random(40, Math.max(41, t.h - 20)), t.trim, { vx: -0.1, vy: 0, life: 260 }, 420)
    }
  },
}

/** One request-area effect's particles at (x, y), already scaled to the level and Tune strength. */
export function requestSpawn(kind: RequestKind, x: number, y: number, scene: Scene): Particle[] {
  const t = toolkit(x, y, scene)
  ART[kind](t)
  return t.out
}
