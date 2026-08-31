import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWandererHour } from '@/hooks/useWandererHour'
import { skyColorsAtHour } from '@/lib/wandererClock'

const GRAIN_COUNT = 80
const WIND_ANGLE = -0.16

interface SandGrain {
  x: number
  y: number
  len: number
  speed: number
  opacity: number
}

function setupCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const parent = canvas.parentElement
  if (!parent) return null
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = parent.clientWidth
  const height = parent.clientHeight
  canvas.width = width * dpr
  canvas.height = height * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(dpr, dpr)
  return { ctx, width, height }
}

/**
 * Wanderer (light theme) login backdrop — "desert" (ADR-023 §3.6). A three-layer parallax
 * dune silhouette + ruins + birds (SVG), a sandstorm canvas, and a real-time sky-gradient
 * canvas driven by the local clock (`useWandererHour`, shared with `BrandDisc` so the sky and
 * disc position never drift out of sync).
 */
export function WandererBackdrop() {
  const hour = useWandererHour()
  const prefersReducedMotion = usePrefersReducedMotion()
  const skyCanvasRef = useRef<HTMLCanvasElement>(null)
  const sandCanvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = skyCanvasRef.current
    if (!canvas) return
    const setup = setupCanvas(canvas)
    if (!setup) return
    const { ctx, width, height } = setup
    const { top, bottom } = skyColorsAtHour(hour)
    const gradient = ctx.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, top)
    gradient.addColorStop(1, bottom)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
  }, [hour])

  useEffect(() => {
    const canvas = sandCanvasRef.current
    if (!canvas) return
    const setup = setupCanvas(canvas)
    if (!setup) return
    const { ctx, width, height } = setup

    const grains: SandGrain[] = Array.from({ length: GRAIN_COUNT }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 16 + Math.random() * 52,
      speed: 1.5 + Math.random() * 4.5,
      opacity: 0.1 + Math.random() * 0.36,
    }))

    let animationFrameId: number | undefined

    function drawFrame() {
      ctx.clearRect(0, 0, width, height)
      for (const grain of grains) {
        grain.x += grain.speed
        if (grain.x > width + 60) {
          grain.x = -60
          grain.y = Math.random() * height
        }
        const x2 = grain.x - grain.len * Math.cos(WIND_ANGLE)
        const y2 = grain.y - grain.len * Math.sin(WIND_ANGLE)
        ctx.strokeStyle = `rgba(255,244,222,${grain.opacity})`
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.moveTo(grain.x, grain.y)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }
      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(drawFrame)
      }
    }

    drawFrame() // always draw at least one static frame, even under reduced motion

    return () => {
      if (animationFrameId !== undefined) cancelAnimationFrame(animationFrameId)
    }
  }, [prefersReducedMotion])

  return (
    <div aria-hidden data-testid="wanderer-backdrop" className="absolute inset-0 z-[1] overflow-hidden">
      <canvas ref={skyCanvasRef} className="absolute inset-0 z-0 h-full w-full" />

      {/* Layering (back to front) matches the reference artifact: far dune, then ruins/birds
          on the horizon between far and mid dune, then mid/near dune in front of them. */}
      <svg
        viewBox="0 0 400 220"
        preserveAspectRatio="none"
        aria-hidden
        className="absolute bottom-0 left-[-5%] z-[3] h-[220px] w-[110%] fill-[var(--w-dune-far)] opacity-90"
      >
        <path d="M0,150 Q100,75 200,120 T400,110 L400,220 L0,220 Z" />
      </svg>
      <svg
        viewBox="0 0 90 60"
        aria-hidden
        className="absolute bottom-[42%] left-[7%] z-[3] w-[110px] fill-[var(--w-dune-near)] opacity-50"
      >
        <path d="M4 60 L4 24 L14 24 L14 40 L24 40 L24 14 L34 14 L34 60Z" />
      </svg>
      <svg
        viewBox="0 0 60 20"
        aria-hidden
        fill="none"
        className="absolute top-[90px] left-[64%] z-[3] w-[70px] stroke-[var(--w-text-dim)] opacity-40"
      >
        <path d="M2 10 Q8 2 14 10 Q20 2 26 10" strokeWidth="1.4" />
        <path d="M32 6 Q38 -2 44 6 Q50 -2 56 6" strokeWidth="1.2" />
      </svg>
      <svg
        viewBox="0 0 400 160"
        preserveAspectRatio="none"
        aria-hidden
        className="absolute bottom-0 left-[-5%] z-[3] h-[160px] w-[110%] fill-[var(--w-dune-mid)]"
      >
        <path d="M0,110 Q120,160 220,95 T400,120 L400,160 L0,160 Z" />
      </svg>
      <svg
        viewBox="0 0 400 108"
        preserveAspectRatio="none"
        aria-hidden
        className="absolute bottom-0 left-[-5%] z-[3] h-[108px] w-[110%] fill-[var(--w-dune-near)]"
      >
        <path d="M0,64 Q140,14 260,66 T400,48 L400,108 L0,108 Z" />
      </svg>

      <canvas ref={sandCanvasRef} className="absolute inset-0 z-[4] h-full w-full" />
    </div>
  )
}
