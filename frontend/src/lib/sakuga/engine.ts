/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { currentWorld, spawn, type EffectKind, type Particle } from './kinds'

export type { EffectKind } from './kinds'

export const MAX_PARTICLES = 160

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
  if (frameId === undefined) frameId = requestAnimationFrame(tick)
}

function tick(now: number): void {
  frameId = undefined
  const dt = lastFrame === undefined ? 16 : Math.min(now - lastFrame, 50)
  lastFrame = now
  for (const particle of particles) particle.age += dt
  particles = particles.filter((particle) => particle.age < particle.life)
  draw()
  if (particles.length > 0) requestFrame()
  else lastFrame = undefined
}

/** Analytic position: a held (on-twos) particle steps instead of sliding. */
function place(particle: Particle) {
  const t =
    particle.hold > 0 ? Math.floor(particle.age / particle.hold) * particle.hold : particle.age
  return {
    x: particle.x0 + particle.vx * t,
    y: particle.y0 + particle.vy * t + 0.5 * particle.gravity * t * t,
    t,
    progress: Math.min(1, t / particle.life),
  }
}

function alphaOf(particle: Particle, t: number): number {
  if (particle.shape === 'puff') return PUFF_ALPHA * (1 - Math.min(1, t / particle.life))
  if (particle.shape === 'scan') return 0.35 * (1 - Math.min(1, t / particle.life))
  if (particle.shape === 'text') {
    const fadeStart = particle.life - 120
    return t <= fadeStart ? 0.9 : 0.9 * (1 - (t - fadeStart) / 120)
  }
  return 0.9 * (1 - Math.min(1, t / particle.life))
}

function drawText(ctx: CanvasRenderingContext2D, particle: Particle, x: number, y: number, t: number) {
  if (!particle.text) return
  const pop = 1.3 - 0.3 * Math.min(1, t / 80)
  ctx.font = FONT
  ctx.textAlign = 'center'
  ctx.save()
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
    ctx.shadowBlur = 8
    ctx.shadowColor = particle.glow
  }
  ctx.fillStyle = particle.colour
  ctx.fillText(particle.text, x, y)
  ctx.restore()
}

function draw(): void {
  if (!context) return
  const ctx = context
  ctx.save()
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
  for (const particle of particles) {
    const { x, y, t, progress } = place(particle)
    const { colour, size, shape } = particle
    const heading = Math.atan2(particle.vy, particle.vx)
    const cos = Math.cos(particle.angle)
    const sin = Math.sin(particle.angle)
    ctx.globalAlpha = alphaOf(particle, t)
    // Shards, sparks and the HUD lettering opt into their own glow; nothing else carries one.
    ctx.shadowBlur = 0
    switch (shape) {
      case 'puff':
        ctx.fillStyle = colour
        ctx.beginPath()
        ctx.arc(x, y, size + PUFF_GROWTH * progress, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'stroke':
        ctx.strokeStyle = colour
        ctx.lineWidth = 2.5
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x - Math.cos(heading) * size * 0.5, y - Math.sin(heading) * size * 0.5)
        ctx.lineTo(x + Math.cos(heading) * size * 0.5, y + Math.sin(heading) * size * 0.5)
        ctx.stroke()
        break
      case 'shard':
        ctx.fillStyle = colour
        ctx.shadowBlur = 6
        ctx.shadowColor = colour
        ctx.beginPath()
        ctx.moveTo(x + cos * size, y + sin * size)
        ctx.lineTo(x - cos * size * 0.5 - sin * size * 0.5, y - sin * size * 0.5 + cos * size * 0.5)
        ctx.lineTo(x - cos * size * 0.5 + sin * size * 0.5, y - sin * size * 0.5 - cos * size * 0.5)
        ctx.closePath()
        ctx.fill()
        break
      case 'spark':
        ctx.fillStyle = colour
        ctx.strokeStyle = colour
        ctx.shadowBlur = 6
        ctx.shadowColor = colour
        ctx.lineWidth = 1
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x - Math.cos(heading) * size * 4, y - Math.sin(heading) * size * 4)
        ctx.lineTo(x, y)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y, size, 0, Math.PI * 2)
        ctx.fill()
        break
      case 'scan':
        // Alternate 32 ms steps only: the line flickers like a broken signal.
        if (Math.floor(t / 32) % 2 === 0) {
          ctx.fillStyle = colour
          ctx.fillRect(x - size / 2, y, size, 1)
        }
        break
      case 'text':
        drawText(ctx, particle, x, y, t)
        break
    }
  }
  ctx.restore()
}

/** Adds one effect at viewport point (x, y), mounting the canvas and the loop only if needed. */
export function start(kind: EffectKind, x: number, y: number): void {
  const element = ensureCanvas()
  const dpr = window.devicePixelRatio || 1
  element.width = Math.round(window.innerWidth * dpr)
  element.height = Math.round(window.innerHeight * dpr)
  if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0)
  for (const particle of spawn(kind, currentWorld(), x, y)) {
    if (particles.length >= MAX_PARTICLES) break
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

/** Stops the loop, drops every particle and removes the canvas. */
export function teardown(): void {
  if (frameId !== undefined) {
    cancelAnimationFrame(frameId)
    frameId = undefined
  }
  particles = []
  lastFrame = undefined
  canvas?.remove()
  canvas = null
  context = null
}
