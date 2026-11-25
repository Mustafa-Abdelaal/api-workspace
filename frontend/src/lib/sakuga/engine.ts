/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

export const MAX_PARTICLES = 160

/** The one effect kind of this slice; SAKUGA-FX-a2 adds the real ones. */
export type EffectKind = 'burst'

const BURST_COUNT = 24
const BURST_LIFE = 380

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  remaining: number
}

let canvas: HTMLCanvasElement | null = null
let context: CanvasRenderingContext2D | null = null
let particles: Particle[] = []
let frameId: number | undefined
let lastFrame: number | undefined
let colour = '#888'

function ensureCanvas(): HTMLCanvasElement {
  if (canvas?.isConnected) return canvas
  const next = document.createElement('canvas')
  next.className = 'pointer-events-none fixed inset-0 z-[100] h-full w-full'
  next.setAttribute('aria-hidden', 'true')
  document.body.appendChild(next)
  canvas = next
  context = next.getContext('2d')
  return next
}

function requestFrame(): void {
  if (frameId === undefined) frameId = requestAnimationFrame(tick)
}

function tick(now: number): void {
  frameId = undefined
  const dt = lastFrame === undefined ? 16 : Math.min(now - lastFrame, 50)
  lastFrame = now
  for (const particle of particles) {
    particle.x += particle.vx * dt
    particle.y += particle.vy * dt
    particle.remaining -= dt
  }
  particles = particles.filter((particle) => particle.remaining > 0)
  draw()
  if (particles.length > 0) requestFrame()
  else lastFrame = undefined
}

function draw(): void {
  if (!context) return
  context.save()
  context.clearRect(0, 0, window.innerWidth, window.innerHeight)
  context.fillStyle = colour
  for (const particle of particles) {
    context.globalAlpha = Math.max(0, particle.remaining / BURST_LIFE)
    context.beginPath()
    context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2)
    context.fill()
  }
  context.restore()
}

function addBurst(x: number, y: number): void {
  for (let i = 0; i < BURST_COUNT; i++) {
    if (particles.length >= MAX_PARTICLES) return
    const angle = (Math.PI * 2 * i) / BURST_COUNT + (Math.random() - 0.5) * 0.2
    const speed = 0.15 + Math.random() * 0.2
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 2 + Math.random() * 2,
      remaining: BURST_LIFE,
    })
  }
}

/** Adds one effect at viewport point (x, y), mounting the canvas and the loop only if needed. */
export function start(kind: EffectKind, x: number, y: number): void {
  const element = ensureCanvas()
  const dpr = window.devicePixelRatio || 1
  element.width = Math.round(window.innerWidth * dpr)
  element.height = Math.round(window.innerHeight * dpr)
  if (context) context.setTransform(dpr, 0, 0, dpr, 0, 0)
  colour = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#888'
  if (kind === 'burst') addBurst(x, y)
  if (particles.length > 0) requestFrame()
}

/** How many particles are alive; 0 means the loop is idle. */
export function activeParticleCount(): number {
  return particles.length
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
