/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { boostActions, boostParticles, resetBoost, type BoostActions, type TargetSize } from './boost'
import { requestSpawn, isRequestKind } from './effects/request'
import { workspaceSpawn, isWorkspaceKind } from './effects/workspace'
import { editorSpawn, isEditorKind } from './effects/editors'
import { chromeSpawn, isChromeKind } from './effects/chrome'
import { typingSpawn, isTypingKind } from './effects/typing'
import { workflowSpawn, isWorkflowKind } from './effects/workflows'
import { currentWorld, particle, spawnScaled, type EffectKind, type Particle } from './kinds'
import type { EffectOptions } from './registry'
import type { Level } from './registry'

export type { EffectKind } from './kinds'

export const MAX_PARTICLES = 520
/** The canvas covers the window, so each extra step of pixel density is paid on every frame. */
const MAX_CANVAS_SCALE = 1.25

/**
 * The glow without `shadowBlur`, which blurs on the CPU for every shape on every frame: the same
 * path drawn once wide and faint, under the shape itself.
 */
function glowStroke(ctx: CanvasRenderingContext2D, colour: string, width: number): void {
  const alpha = ctx.globalAlpha
  const lineWidth = ctx.lineWidth
  ctx.globalAlpha = alpha * 0.28
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.stroke()
  ctx.globalAlpha = alpha
  ctx.lineWidth = lineWidth
}

/** A puff's radius grows from its spawned `size` (3) to 10 over its life. */
const PUFF_GROWTH = 7
/**
 * Dust puffs start on the target's centre and drift slowly, so they stay over its label for
 * most of their life: at half strength the label still reads through them.
 */
const PUFF_ALPHA = 0.5
const FONT = '700 20px system-ui, "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif'
const SHAKE = 'animate-[card-shake_0.4s_cubic-bezier(0.36,0.07,0.19,0.97)_both]'
const SHAKE_MS = 400

let canvas: HTMLCanvasElement | null = null
let context: CanvasRenderingContext2D | null = null
let particles: Particle[] = []
let frameId: number | undefined
let lastFrame: number | undefined
/** Engine-wide multiplier on every frame's elapsed time: 1 normally, 0.05 during a freeze frame. */
let timeScale = 1
/** When the last flash events started (ms), for the rolling flash budget. */
let flashTimes: number[] = []
let lastImpact = -Infinity
const shakes = new WeakMap<
  Element,
  { timer: ReturnType<typeof setTimeout>; finish: (event?: Event) => void }
>()

function ensureCanvas(): HTMLCanvasElement {
  if (canvas?.isConnected) return canvas
  canvas = document.createElement('canvas')
  canvas.className = 'pointer-events-none fixed inset-0 z-[100] h-full w-full'
  canvas.setAttribute('aria-hidden', 'true')
  document.body.appendChild(canvas)
  context = canvas.getContext('2d')
  return canvas
}

function requestFrame(): void {
  canvas?.classList.remove('hidden')
  if (frameId === undefined) frameId = requestAnimationFrame(tick)
}

function tick(now: number): void {
  frameId = undefined
  const dt = lastFrame === undefined ? 16 : Math.min(now - lastFrame, 50)
  lastFrame = now
  // Title cards and letterbox bars run on real time: they are what a freeze frame is drawn over.
  for (const particle of particles) {
    particle.age += particle.shape === 'title' || particle.shape === 'letterbox' ? dt : dt * timeScale
  }
  // Compacted in place: a new array every frame is garbage the collector pauses for.
  let live = 0
  for (const particle of particles) if (particle.age < particle.life) particles[live++] = particle
  particles.length = live
  draw()
  if (particles.length > 0) requestFrame()
  else {
    lastFrame = undefined
    guardsAt = -Infinity
    // An empty window-sized canvas is still a layer to composite.
    canvas?.classList.add('hidden')
  }
}

/** Analytic position: a held (on-twos) particle steps instead of sliding. */
function place(particle: Particle) {
  const t =
    particle.hold > 0 ? Math.floor(particle.age / particle.hold) * particle.hold : particle.age
  // Drag (Bold and up) makes a burst fly out fast and settle instead of gliding at one speed.
  const run = particle.drag ? (1 - Math.exp(-particle.drag * t)) / particle.drag : t
  return {
    x: particle.x0 + particle.vx * run,
    y: particle.y0 + particle.vy * run + 0.5 * particle.gravity * t * t,
    t,
    progress: Math.min(1, t / particle.life),
  }
}

function baseAlpha(particle: Particle, t: number): number {
  const progress = Math.min(1, t / particle.life)
  if (particle.shape === 'puff') return PUFF_ALPHA * (1 - progress)
  if (particle.shape === 'scan') return 0.35 * (1 - progress)
  if (particle.shape === 'text') {
    const fadeStart = particle.life - 120
    return t <= fadeStart ? 0.9 : 0.9 * (1 - (t - fadeStart) / 120)
  }
  if (particle.shape === 'flash') return (particle.a0 ?? 0.5) * Math.pow(1 - progress, 1.5)
  if (particle.shape === 'slash') return progress < 0.55 ? 0.95 : 0.95 * (1 - (progress - 0.55) / 0.45)
  // The band and the bars shape their own fade in and out while drawing.
  if (particle.shape === 'title' || particle.shape === 'letterbox') return 1
  return 0.9 * (1 - progress)
}

function alphaOf(particle: Particle, t: number): number {
  return Math.max(0, baseAlpha(particle, t) * (particle.alpha ?? 1))
}

const easeOut = (u: number) => 1 - (1 - u) * (1 - u)
const easeIn = (u: number) => u * u

function drawText(ctx: CanvasRenderingContext2D, particle: Particle, x: number, y: number, t: number) {
  if (!particle.text) return
  // The lettering's `size` is its pixel size; the font is drawn at 20 px and scaled, so 20 is the shipped look.
  const pop = (1.3 - 0.3 * Math.min(1, t / 80)) * (particle.size / 20)
  ctx.font = FONT
  ctx.textAlign = 'center'
  ctx.save()
  if (particle.jitter) {
    const step = Math.floor(t / 40)
    x += Math.sin(step * 91.7) * particle.jitter
    y += Math.cos(step * 53.3) * particle.jitter
  }
  // Turn and pop the lettering about its own anchor, so it keeps its position.
  ctx.translate(x, y)
  ctx.rotate(particle.angle)
  ctx.scale(pop, pop)
  ctx.translate(-x, -y)
  if (particle.outline) {
    ctx.strokeStyle = particle.outline
    ctx.lineWidth = 3
    ctx.strokeText(particle.text, x, y)
  } else if (particle.glow) {
    ctx.save()
    ctx.globalAlpha *= 0.35
    ctx.strokeStyle = particle.glow
    ctx.lineWidth = 5
    ctx.lineJoin = 'round'
    ctx.strokeText(particle.text, x, y)
    ctx.restore()
  }
  ctx.fillStyle = particle.colour
  ctx.fillText(particle.text, x, y)
  ctx.restore()
}

/** Wanderer: an open ink circle (an ensō) whose gap drifts; Duelist: a glowing hexagon that turns. */
function drawRing(ctx: CanvasRenderingContext2D, particle: Particle, x: number, y: number, progress: number) {
  const radius = Math.max(0.5, particle.size + (particle.grow ?? 0) * easeOut(progress))
  const lw = particle.lw ?? 2.5
  ctx.strokeStyle = particle.colour
  ctx.lineWidth = Math.max(0.6, lw * (1 - progress))
  ctx.lineCap = 'round'
  ctx.beginPath()
  if (particle.glow) {
    if (particle.round) {
      ctx.arc(x, y, radius, 0, Math.PI * 2)
    } else {
      for (let i = 0; i <= 6; i++) {
        const a = (i * Math.PI) / 3 + particle.angle * 3 + progress * 0.8
        if (i === 0) ctx.moveTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius)
        else ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius)
      }
    }
  } else {
    const start = particle.angle * 8 + progress * 0.6
    ctx.lineWidth = Math.max(0.8, lw * 1.15 * (1 - progress * 0.7))
    // A gap of about 40 degrees: the arc covers 1.78 π.
    ctx.ellipse(x, y, radius, radius * 0.93, particle.angle, start, start + Math.PI * 1.78)
  }
  if (particle.glow) glowStroke(ctx, particle.colour, ctx.lineWidth + 6)
  ctx.stroke()
}

/** Wanderer: four hand-drawn strokes that overshoot the corners and re-wobble each held step; Duelist: a chamfered HUD frame. */
function drawFrame(ctx: CanvasRenderingContext2D, particle: Particle, x: number, y: number, t: number, progress: number) {
  const pad = (particle.grow ?? 0) * easeOut(progress)
  const w = (particle.w ?? 0) + pad * 2
  const h = (particle.h ?? 0) + pad * 2
  ctx.strokeStyle = particle.colour
  ctx.lineWidth = Math.max(0.8, (particle.lw ?? 2) * (1 - progress * 0.5))
  if (particle.glow) {
    const k = Math.min(7, w / 4, h / 4)
    ctx.beginPath()
    ctx.moveTo(x - w / 2 + k, y - h / 2)
    ctx.lineTo(x + w / 2, y - h / 2)
    ctx.lineTo(x + w / 2, y + h / 2 - k)
    ctx.lineTo(x + w / 2 - k, y + h / 2)
    ctx.lineTo(x - w / 2, y + h / 2)
    ctx.lineTo(x - w / 2, y - h / 2 + k)
    ctx.closePath()
    glowStroke(ctx, particle.colour, ctx.lineWidth + 6)
    ctx.stroke()
    return
  }
  const wobble = (n: number) => {
    const v = Math.sin((Math.floor(t / 40) + 1) * 12.9898 + n * 78.233 + (particle.seed ?? 0) * 43.1) * 43758.5453
    return (v - Math.floor(v) - 0.5) * 3
  }
  const e = 4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x - w / 2 - e, y - h / 2 + wobble(1))
  ctx.lineTo(x + w / 2 + e * 0.5, y - h / 2 + wobble(2))
  ctx.moveTo(x + w / 2 + wobble(3), y - h / 2 - e)
  ctx.lineTo(x + w / 2 + wobble(4), y + h / 2 + e * 0.5)
  ctx.moveTo(x + w / 2 + e, y + h / 2 + wobble(5))
  ctx.lineTo(x - w / 2 - e * 0.5, y + h / 2 + wobble(6))
  ctx.moveTo(x - w / 2 + wobble(7), y + h / 2 + e)
  ctx.lineTo(x - w / 2 + wobble(8), y - h / 2 - e * 0.5)
  ctx.stroke()
}

/** Four corner marks closing in on a rect; glowing in the Duelist's HUD. */
function drawBrackets(ctx: CanvasRenderingContext2D, particle: Particle, x: number, y: number, progress: number) {
  const pad = (1 - easeOut(progress)) * (particle.grow ?? 0) + 2
  const hw = (particle.w ?? 0) / 2 + pad
  const hh = (particle.h ?? 0) / 2 + pad
  const arm = Math.min(10, hw, hh)
  ctx.strokeStyle = particle.colour
  ctx.lineWidth = particle.lw ?? 2
  ctx.lineCap = 'square'
  ctx.beginPath()
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(x + sx * hw, y + sy * (hh - arm))
    ctx.lineTo(x + sx * hw, y + sy * hh)
    ctx.lineTo(x + sx * (hw - arm), y + sy * hh)
  }
  if (particle.glow) glowStroke(ctx, particle.colour, ctx.lineWidth + 5)
  ctx.stroke()
}

/** Wanderer: a tapered brush stroke (fat start, thin flick); Duelist: a symmetric glowing blade with a white core. */
function drawSlash(ctx: CanvasRenderingContext2D, particle: Particle, t: number) {
  const head = easeOut(Math.min(1, t / (particle.life * 0.55)))
  const tail = easeIn(Math.max(0, (t - particle.life * 0.3) / (particle.life * 0.7)))
  const dx = (particle.x1 ?? particle.x0) - particle.x0
  const dy = (particle.y1 ?? particle.y0) - particle.y0
  const length = Math.hypot(dx, dy) || 1
  const bend = (particle.bend ?? 0) * length
  const at = (u: number) => ({
    x: particle.x0 + dx * u + (-dy / length) * bend * Math.sin(Math.PI * u),
    y: particle.y0 + dy * u + (dx / length) * bend * Math.sin(Math.PI * u),
  })
  const steps = 10
  const left: Array<[number, number]> = []
  const right: Array<[number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const u = tail + ((head - tail) * i) / steps
    const q = at(u)
    const q2 = at(Math.min(1, u + 0.01))
    const tx = q2.x - q.x
    const ty = q2.y - q.y
    const tl = Math.hypot(tx, ty) || 1
    const taper = particle.glow
      ? Math.sin((Math.PI * i) / steps)
      : Math.sin(Math.PI * (0.12 + (0.88 * i) / steps)) * (1.05 - (0.55 * i) / steps)
    const half = particle.size * Math.max(0, taper)
    left.push([q.x - (ty / tl) * half, q.y + (tx / tl) * half])
    right.push([q.x + (ty / tl) * half, q.y - (tx / tl) * half])
  }
  ctx.fillStyle = particle.colour
  ctx.beginPath()
  left.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1])
  ctx.closePath()
  if (particle.glow) glowStroke(ctx, particle.colour, 8)
  ctx.fill()
  if (particle.glow && particle.size >= 1.2) {
    ctx.globalAlpha *= 0.8
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1
    ctx.beginPath()
    const a = at(tail)
    const b = at(head)
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
}

/** Wanderer: a manga ink wedge that fattens outward; Duelist: a thin straight line. */
function drawSpeedline(ctx: CanvasRenderingContext2D, particle: Particle, x: number, y: number, progress: number) {
  const r0 = particle.r0 ?? 0
  const r1 = particle.r1 ?? 0
  const inner = r0 + (r1 - r0) * 0.45 * progress
  const outer = r0 + (r1 - r0) * easeOut(progress)
  const cos = Math.cos(particle.angle)
  const sin = Math.sin(particle.angle)
  ctx.strokeStyle = particle.colour
  ctx.fillStyle = particle.colour
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x + cos * inner, y + sin * inner)
  if (particle.wedge) {
    const half = (particle.lw ?? 2) * 1.6
    ctx.lineTo(x + cos * outer - sin * half, y + sin * outer + cos * half)
    ctx.lineTo(x + cos * outer + sin * half, y + sin * outer - cos * half)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.lineWidth = particle.lw ?? 1.5
    ctx.lineTo(x + cos * outer, y + sin * outer)
    ctx.stroke()
  }
}

/**
 * The Anime opening title card, drawn on the canvas across the top third (never over the response
 * panel, and it does not dim the page). Wanderer (`hold` > 0): a paper band with ink borders and
 * an ink kanji over an offset shadow, sliding in on twos. Duelist: a dark band with glowing
 * borders and a kanji with chromatic edges, opening vertically. `colour` is the band, `outline`
 * the ink and border, `glow` the accent; `text` is the kanji and `sub` the English subtitle.
 */
function drawTitle(ctx: CanvasRenderingContext2D, particle: Particle, progress: number) {
  const width = window.innerWidth
  const height = window.innerHeight
  const band = Math.min(150, height * 0.22)
  const top = height * 0.08
  const wanderer = particle.hold > 0
  const ink = particle.outline ?? particle.colour
  const accent = particle.glow ?? ink
  ctx.save()
  if (wanderer) {
    const slide = progress < 0.17 ? -(1 - progress / 0.17) * width : progress > 0.83 ? ((progress - 0.83) / 0.17) * width : 0
    ctx.translate(slide, 0)
  } else {
    const open = Math.max(0.02, Math.min(1, progress / 0.17, (1 - progress) / 0.17))
    ctx.translate(0, top + band / 2)
    ctx.scale(1, open)
    ctx.translate(0, -(top + band / 2))
  }
  ctx.fillStyle = particle.colour
  ctx.fillRect(0, top, width, band)
  ctx.strokeStyle = wanderer ? ink : accent
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, top)
  ctx.lineTo(width, top)
  ctx.moveTo(0, top + band)
  ctx.lineTo(width, top + band)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.font = `900 ${Math.round(band * 0.5)}px system-ui, "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif`
  const cx = width / 2
  const cy = top + band * 0.58
  const kanji = particle.text ?? ''
  // The offset shadow (Wanderer) or the two chromatic edges (Duelist), then the ink.
  ctx.fillStyle = accent
  if (wanderer) {
    ctx.fillText(kanji, cx + 3, cy + 3)
  } else {
    ctx.fillText(kanji, cx - 2, cy)
    ctx.fillText(kanji, cx + 2, cy)
  }
  ctx.fillStyle = ink
  ctx.fillText(kanji, cx, cy)
  if (particle.sub) {
    ctx.font = `700 ${Math.round(band * 0.14)}px system-ui, sans-serif`
    ctx.fillText(wanderer ? particle.sub : particle.sub.split('').join(' '), cx, top + band * 0.88)
  }
  ctx.restore()
}

/** Black bars over the top and bottom 10 % of the window: the freeze frame's "hold the pose". */
function drawLetterbox(ctx: CanvasRenderingContext2D, progress: number) {
  const bar = window.innerHeight * 0.1
  const reveal = Math.min(1, progress / 0.12, (1 - progress) / 0.12)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, window.innerWidth, bar * reveal)
  ctx.fillRect(0, window.innerHeight - bar * reveal, window.innerWidth, bar * reveal)
}

/** Selector for the areas particles must never hide: an open dialog and anything marked `data-sakuga-protected` (the response body). */
const PROTECTED_SELECTOR = '[role="dialog"], [data-sakuga-protected]'
/** Inside a protected area a particle draws at this alpha at most: it never hides it (the dust rule, for every shape). */
const PROTECTED_ALPHA = 0.5
const NEVER_THINNED = new Set(['flash', 'title', 'letterbox'])
/** How long the protected rectangles are reused: measuring them every frame forces layout. */
const GUARDS_TTL_MS = 250
let guards: DOMRect[] = []
let guardsAt = -Infinity

function protectedRects(): DOMRect[] {
  const now = performance.now()
  if (now - guardsAt >= GUARDS_TTL_MS) {
    guardsAt = now
    guards = Array.from(document.querySelectorAll(PROTECTED_SELECTOR), (el) => el.getBoundingClientRect())
  }
  return guards
}

function draw(): void {
  if (!context) return
  const ctx = context
  const rects = protectedRects()
  ctx.save()
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
  for (const particle of particles) {
    // A negative age is a start delay: the particle waits unseen until its age reaches 0.
    if (particle.age < 0) continue
    const { x, y, t, progress } = place(particle)
    const { colour, size, shape } = particle
    const heading = Math.atan2(particle.vy, particle.vx)
    const cos = Math.cos(particle.angle)
    const sin = Math.sin(particle.angle)
    let alpha = alphaOf(particle, t)
    if (
      !NEVER_THINNED.has(shape) &&
      rects.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
    ) {
      alpha = Math.min(alpha, PROTECTED_ALPHA)
    }
    ctx.globalAlpha = alpha
    switch (shape) {
      case 'puff':
        ctx.fillStyle = colour
        ctx.beginPath()
        ctx.arc(x, y, size + (particle.growth ?? PUFF_GROWTH) * progress, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'stroke':
        ctx.strokeStyle = colour
        ctx.lineWidth = particle.lw ?? 2.5
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x - Math.cos(heading) * size * 0.5, y - Math.sin(heading) * size * 0.5)
        ctx.lineTo(x + Math.cos(heading) * size * 0.5, y + Math.sin(heading) * size * 0.5)
        ctx.stroke()
        break
      case 'shard':
        ctx.fillStyle = colour
        ctx.beginPath()
        ctx.moveTo(x + cos * size, y + sin * size)
        ctx.lineTo(x - cos * size * 0.5 - sin * size * 0.5, y - sin * size * 0.5 + cos * size * 0.5)
        ctx.lineTo(x - cos * size * 0.5 + sin * size * 0.5, y - sin * size * 0.5 - cos * size * 0.5)
        ctx.closePath()
        glowStroke(ctx, colour, 4)
        ctx.fill()
        break
      case 'spark':
        ctx.fillStyle = colour
        ctx.strokeStyle = colour
        ctx.lineWidth = 1
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x - Math.cos(heading) * size * 4, y - Math.sin(heading) * size * 4)
        ctx.lineTo(x, y)
        glowStroke(ctx, colour, 5)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y, size, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'scan':
        // Alternate 32 ms steps only: the line flickers like a broken signal.
        if (Math.floor(t / 32) % 2 === 0) {
          ctx.fillStyle = colour
          ctx.fillRect(x - size / 2, y, size, particle.lw ?? 1)
        }
        break
      case 'text':
        drawText(ctx, particle, x, y, t)
        break
      case 'ring':
        drawRing(ctx, particle, x, y, progress)
        break
      case 'frame':
        drawFrame(ctx, particle, x, y, t, progress)
        break
      case 'brackets':
        drawBrackets(ctx, particle, x, y, progress)
        break
      case 'slash':
        drawSlash(ctx, particle, t)
        break
      case 'speedline':
        drawSpeedline(ctx, particle, x, y, progress)
        break
      case 'flash':
        ctx.fillStyle = colour
        if (particle.w) ctx.fillRect(x - particle.w / 2, y - (particle.h ?? 0) / 2, particle.w, particle.h ?? 0)
        else ctx.fillRect(0, 0, window.innerWidth, window.innerHeight)
        break
      case 'bar':
        // Glitch bars flicker in 24 ms steps.
        if (Math.floor(t / 24) % 2 === 0) {
          ctx.fillStyle = colour
          ctx.fillRect(x, y, particle.w ?? 0, particle.h ?? 0)
        }
        break
      case 'title':
        drawTitle(ctx, particle, progress)
        break
      case 'letterbox':
        drawLetterbox(ctx, progress)
        break
    }
  }
  ctx.restore()
}

/** A flash event is a full-frame (over 25 % of the window) flash or a title card appearing. */
function isFlashEvent(particle: Particle): boolean {
  if (particle.shape === 'title') return true
  if (particle.shape !== 'flash') return false
  return !particle.w || particle.w * (particle.h ?? 0) > 0.25 * window.innerWidth * window.innerHeight
}

/**
 * The flash budget (WCAG 2.3.1): at most three flash events in any rolling 1000 ms, counted
 * across every effect. Returns whether this one may happen, and counts it when it may.
 */
export function flashEvent(): boolean {
  const now = performance.now()
  flashTimes = flashTimes.filter((at) => now - at < 1000)
  if (flashTimes.length >= 3) return false
  flashTimes.push(now)
  return true
}

/** Scales every particle's elapsed time: 1 normally, 0.05 during a freeze frame. */
export function setTimeScale(scale: number): void {
  timeScale = scale
}

/** What `start` needs to know beyond where and which effect. */
export interface StartParams {
  level?: Level
  /** Tune strength, 0–1.5. */
  strength?: number
  /** The target element's size, for the frames and brackets a level adds. */
  size?: TargetSize
  /** What the caller knows about this moment (the status, the edge hit, the tab it came from). */
  options?: EffectOptions
}

/** The freeze frame: slow motion with letterbox bars, one at a time, for `ms`. */
let freezing = false
const FREEZE_SCALE = 0.05

function freezeFrame(ms: number): void {
  if (freezing) return
  freezing = true
  setTimeScale(FREEZE_SCALE)
  emit([particle('letterbox', 0, 0, '#000', 0, { life: ms })])
  setTimeout(() => {
    freezing = false
    setTimeScale(1)
  }, ms)
}

/** Runs the window-wide extras (screen shake, impact frame, chromatic split, freeze frame). */
function runBoostActions(actions: BoostActions): void {
  const hit = () => {
    if (actions.shakeAmp) shakeScreen(actions.shakeAmp)
    if (actions.impact) impactFrame()
    if (actions.chroma) chromaSplit()
  }
  // A delayed burst (the power-up) hits when it bursts; the freeze frame starts at once.
  if (actions.delay) setTimeout(hit, actions.delay)
  else hit()
  if (actions.freeze) freezeFrame(actions.freeze)
}

/** Adds one effect at viewport point (x, y), mounting the canvas and the loop only if needed. */
export function start(kind: EffectKind, x: number, y: number, params: StartParams = {}): void {
  const element = ensureCanvas()
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_SCALE)
  const width = Math.round(window.innerWidth * dpr)
  const height = Math.round(window.innerHeight * dpr)
  // Setting a canvas size reallocates the whole window-sized buffer, and typing starts an effect
  // per key: resize only when the window really changed.
  if (element.width !== width || element.height !== height) {
    element.width = width
    element.height = height
  }
  if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0)
  const world = currentWorld()
  const level = params.level ?? 'subtle'
  const strength = params.strength ?? 1
  const options = params.options ?? {}
  const scene = { world, level, strength, size: params.size, options }
  emit(
    isRequestKind(kind)
      ? requestSpawn(kind, x, y, scene)
      : isWorkspaceKind(kind)
        ? workspaceSpawn(kind, x, y, scene)
        : isEditorKind(kind)
          ? editorSpawn(kind, x, y, scene)
          : isTypingKind(kind)
            ? typingSpawn(kind, x, y, scene)
            : isChromeKind(kind)
              ? chromeSpawn(kind, x, y, scene)
              : isWorkflowKind(kind)
                ? workflowSpawn(kind, x, y, scene)
                : spawnScaled(kind, world, x, y, level, strength),
  )
  // Subtle is the identity: only Bold and up add the level's extras.
  if (level === 'subtle') return
  emit(boostParticles(kind, world, x, y, params.size, level, strength, options))
  runBoostActions(boostActions(kind, world, level, strength, options))
}

/**
 * Adds ready-made particles to the loop, keeping the particle cap, the flash budget and the
 * dialog rule. `start` goes through here; so does any effect that builds its own shapes.
 */
export function emit(list: Particle[]): void {
  ensureCanvas()
  // A new effect re-measures: a dialog or response body may have appeared since the last one.
  guardsAt = -Infinity
  const dialogOpen = document.querySelector('[role="dialog"]') !== null
  for (const particle of list) {
    if (particles.length >= MAX_PARTICLES) break
    // A title card never opens over a dialog; a flash event over the budget is skipped,
    // and the rest of the effect still plays.
    if (particle.shape === 'title' && dialogOpen) continue
    if (isFlashEvent(particle) && !flashEvent()) continue
    particles.push(particle)
  }
  if (particles.length > 0) requestFrame()
}
/** How many particles are alive; 0 means the loop is idle. */
export function activeParticleCount(): number {
  return particles.length
}

/**
 * Shakes `el` sideways once with the login card's own keyframe (a Tailwind class already in
 * index.css, so no CSS or inline style is added), restarting a run still in progress.
 */
export function shake(el: Element): void {
  const previous = shakes.get(el)
  if (previous !== undefined) {
    clearTimeout(previous.timer)
    el.removeEventListener('animationend', previous.finish)
  }
  if (el.classList.contains(SHAKE)) {
    el.classList.remove(SHAKE)
    void (el as HTMLElement).offsetWidth
  }
  el.classList.add(SHAKE)
  const finish = (event?: Event) => {
    // A child's own animation ending bubbles here too; only the shake's own end counts.
    if (event && event.target !== el) return
    const current = shakes.get(el)
    if (current !== undefined) clearTimeout(current.timer)
    shakes.delete(el)
    el.classList.remove(SHAKE)
    el.removeEventListener('animationend', finish)
  }
  shakes.set(el, { timer: setTimeout(finish, SHAKE_MS), finish })
  el.addEventListener('animationend', finish)
}

/**
 * Element animations are Tailwind classes whose keyframes live in index.css (beside
 * `card-shake`): the class is added, and removed when its time is up. The screen shake is the
 * exception (see `shakeScreen`).
 */
// Both are fixed overlays drawn by index.css on the app root: no filter over the whole app.
const IMPACT_FLASH = 'sakuga-impact'
const CHROMA_SPLIT = 'sakuga-chroma'
const POPS = {
  'pop-in': 'animate-[pop-in_0.18s_ease-out_both]',
  'pop-out': 'animate-[pop-out_0.18s_ease-in_both]',
  squash: 'animate-[squash_0.16s_ease-out_both]',
  rise: 'animate-[rise_0.3s_ease-out_both]',
  drop: 'animate-[drop_0.3s_ease-in_both]',
  fade: 'animate-[fade_0.3s_linear_both]',
  'bump-up': 'animate-[bump-up_0.15s_ease-out_both]',
  'bump-down': 'animate-[bump-down_0.15s_ease-out_both]',
} as const
export type PopKind = keyof typeof POPS
/** At most one impact frame per this many ms. */
const IMPACT_GAP = 1200

const pulses = new WeakMap<Element, Map<string, ReturnType<typeof setTimeout>>>()

/** Adds `classes` to `el` for `ms`, restarting a run of the same classes still in progress. */
function pulse(el: Element, classes: string, ms: number): void {
  const names = classes.split(' ')
  const running = pulses.get(el) ?? new Map<string, ReturnType<typeof setTimeout>>()
  pulses.set(el, running)
  const previous = running.get(classes)
  if (previous !== undefined) {
    clearTimeout(previous)
    el.classList.remove(...names)
    void (el as HTMLElement).offsetWidth
  }
  el.classList.add(...names)
  running.set(
    classes,
    setTimeout(() => {
      el.classList.remove(...names)
      running.delete(classes)
    }, ms),
  )
}

function appRoot(): Element | null {
  return document.querySelector('#root > div')
}

const SCREEN_SHAKE_AMPS = [4, 6, 12, 16]
const SCREEN_SHAKE_ID = 'sakuga-screen-shake'
/** Offset in percent of the run, then x and y as a share of the amplitude. */
const SCREEN_SHAKE_STEPS = [
  [0, 0, 0],
  [12, -1, 0.4],
  [30, 1, -0.4],
  [48, -0.7, 0.3],
  [66, 0.5, -0.2],
  [84, -0.25, 0],
  [100, 0, 0],
]

/**
 * Shakes the app shell; `amp` (px) snaps to the nearest level amplitude (4, 6, 12 or 16). One Web
 * Animation with plain lengths: toggling classes on the app root restyled every element in the app
 * and forced a reflow to restart. Without the API (old browsers, jsdom) nothing shakes.
 */
export function shakeScreen(amp: number): void {
  const root = appRoot()
  if (!root || typeof root.animate !== 'function') return
  const nearest = SCREEN_SHAKE_AMPS.reduce((best, candidate) =>
    Math.abs(candidate - amp) < Math.abs(best - amp) ? candidate : best,
  )
  for (const running of root.getAnimations()) if (running.id === SCREEN_SHAKE_ID) running.cancel()
  root.animate(
    SCREEN_SHAKE_STEPS.map(([at, x, y]) => ({ offset: at / 100, transform: `translate(${nearest * x}px, ${nearest * y}px)` })),
    { duration: SHAKE_MS, easing: 'linear', id: SCREEN_SHAKE_ID },
  )
}

/** One white flash held 80 ms, at most once per 1200 ms and inside the flash budget. */
export function impactFrame(): void {
  const root = appRoot()
  const now = performance.now()
  if (!root || now - lastImpact < IMPACT_GAP || !flashEvent()) return
  lastImpact = now
  pulse(root, IMPACT_FLASH, 100)
}

/** Red and cyan edges for 240 ms (Duelist), inside the flash budget; offsets stay within 6 px. */
export function chromaSplit(): void {
  const root = appRoot()
  if (!root || !flashEvent()) return
  pulse(root, CHROMA_SPLIT, 260)
}

/** Plays one DOM pop (transform and opacity only) on `el`. */
export function pop(el: Element, kind: PopKind): void {
  pulse(el, POPS[kind], 400)
}

/** Stops the loop, drops every particle and removes the canvas. */
export function teardown(): void {
  if (frameId !== undefined) {
    cancelAnimationFrame(frameId)
    frameId = undefined
  }
  particles = []
  timeScale = 1
  flashTimes = []
  lastImpact = -Infinity
  guardsAt = -Infinity
  freezing = false
  resetBoost()
  lastFrame = undefined
  canvas?.remove()
  canvas = null
  context = null
}
