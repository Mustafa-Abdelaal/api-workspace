import { useEffect, useRef } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useStagePointer } from '@/hooks/useStagePointer'
import { useTumbleweeds } from '@/hooks/useTumbleweeds'
import { useWandererHour } from '@/hooks/useWandererHour'
import { DUNES, dunePath } from '@/lib/loginDunes'
import { createParallax, resetParallax, startSceneLoop } from '@/lib/sceneLoop'
import { discPositionAtHour, skyColorsAtHour } from '@/lib/wandererClock'
import { TumbleweedSprite } from '@/components/auth/TumbleweedSprite'
import { WandererFar, WandererMid, WandererNear, WandererSky } from '@/components/auth/WandererScenery'

const GRAIN_COUNT = 80
const WIND_ANGLE = -0.16
/** Sand within this many px of the pointer is blown away from it. */
const GUST_RADIUS = 110
const GUST_STRENGTH = 6

// How far each layer travels across the screen width (px): nearer layers move more. The dunes
// are 110% of the stage wide, so even the near dune's shift never shows its ends.
const DEPTH = { sky: 4, far: 8, mid: 14, near: 22 }

const FAR_DUNE = dunePath(DUNES.far)
const MID_DUNE = dunePath(DUNES.mid)
const NEAR_DUNE = dunePath(DUNES.near)

interface SandGrain {
  x: number
  y: number
  len: number
  speed: number
  opacity: number
}

/**
 * The sky and the sand are soft, so they are drawn at half the stage's size and stretched: a
 * quarter of the pixels to fill on every redraw.
 */
const CANVAS_SCALE = 0.5

function setupCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const parent = canvas.parentElement
  if (!parent) return null
  const width = parent.clientWidth
  const height = parent.clientHeight
  canvas.width = width * CANVAS_SCALE
  canvas.height = height * CANVAS_SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(CANVAS_SCALE, CANVAS_SCALE)
  return { ctx, width, height }
}

/**
 * Wanderer (light theme) login backdrop — "desert" (ADR-023 §3.6). A three-layer dune
 * silhouette + ruins + birds (SVG), a sandstorm canvas, and a real-time sky-gradient canvas
 * driven by the local clock (`useWandererHour`, shared with `BrandDisc` so the sky and disc
 * position never drift out of sync).
 *
 * The scenery (ADR-023 §3.8) sits between the dune layers, and the sandstorm's loop, the scene's
 * one loop, also moves the layers a few pixels against the pointer by depth (parallax) and
 * blows the sand away from it. It pauses while the tab is hidden; reduced motion draws one still
 * frame and leaves the layers in place.
 *
 * Tumbleweeds (ADR-023 §3.9) roll along the mid or near dune: a stray every 10 to 20 seconds and
 * one per `postboyTumbleweed()` call from the console, each restarting the one whistle.
 */
export function WandererBackdrop() {
  const hour = useWandererHour()
  const isDay = discPositionAtHour(hour).isSun
  const prefersReducedMotion = usePrefersReducedMotion()
  const motion = !prefersReducedMotion
  const pointer = useStagePointer(motion)
  const { weeds, remove: removeTumbleweed } = useTumbleweeds(motion)
  const skyCanvasRef = useRef<HTMLCanvasElement>(null)
  const sandCanvasRef = useRef<HTMLCanvasElement>(null)
  const skyLayerRef = useRef<HTMLDivElement>(null)
  const farLayerRef = useRef<HTMLDivElement>(null)
  const midLayerRef = useRef<HTMLDivElement>(null)
  const nearLayerRef = useRef<HTMLDivElement>(null)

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
    const origin = canvas.getBoundingClientRect()
    const layers = [
      { el: skyLayerRef.current, depth: DEPTH.sky },
      { el: farLayerRef.current, depth: DEPTH.far },
      { el: midLayerRef.current, depth: DEPTH.mid },
      { el: nearLayerRef.current, depth: DEPTH.near },
    ]
    const parallax = createParallax()

    const grains: SandGrain[] = Array.from({ length: GRAIN_COUNT }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 16 + Math.random() * 52,
      speed: 1.5 + Math.random() * 4.5,
      opacity: 0.1 + Math.random() * 0.36,
    }))

    function drawFrame(steps = 1) {
      const at = pointer.current
      ctx.clearRect(0, 0, width, height)
      for (const grain of grains) {
        grain.x += grain.speed * steps
        if (at) {
          const dx = grain.x - (at.x - origin.left)
          const dy = grain.y - (at.y - origin.top)
          const dist = Math.hypot(dx, dy)
          if (dist < GUST_RADIUS && dist > 0.1) {
            const push = (1 - dist / GUST_RADIUS) * GUST_STRENGTH * steps
            grain.x += (dx / dist) * push
            grain.y += (dy / dist) * push
          }
        }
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
    }

    if (prefersReducedMotion) {
      drawFrame() // one still frame
      return
    }
    // The sandstorm redraws the whole stage, so it runs on every third frame and blows three times as far.
    let frame = 0
    const stopLoop = startSceneLoop(() => {
      if (frame++ % 3 === 0) drawFrame(3)
      parallax(layers, pointer.current)
    })
    return () => {
      stopLoop()
      resetParallax(layers)
    }
  }, [prefersReducedMotion, pointer])

  return (
    <div aria-hidden data-testid="wanderer-backdrop" className="absolute inset-0 z-[1] overflow-hidden">
      <canvas ref={skyCanvasRef} className="absolute inset-0 z-0 h-full w-full" />

      <div ref={skyLayerRef} data-testid="wanderer-layer-sky" className="absolute inset-0 z-[3]">
        <WandererSky motion={motion} />
      </div>

      {/* Layering (back to front) matches the reference artifact: far dune, then ruins/birds
          on the horizon between far and mid dune, then mid/near dune in front of them. Each
          dune's scenery sits in front of it and behind the next dune. */}
      <div ref={farLayerRef} data-testid="wanderer-layer-far" className="absolute inset-0 z-[3]">
        <svg
          viewBox="0 0 400 220"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute bottom-0 left-[-5%] z-[3] h-[220px] w-[110%] fill-[var(--w-dune-far)] opacity-90"
        >
          <path d={FAR_DUNE} />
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
        <WandererFar motion={motion} />
      </div>

      <div ref={midLayerRef} data-testid="wanderer-layer-mid" className="absolute inset-0 z-[3]">
        <svg
          viewBox="0 0 400 160"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute bottom-0 left-[-5%] z-[3] h-[160px] w-[110%] fill-[var(--w-dune-mid)]"
        >
          <path d={MID_DUNE} />
        </svg>
        <WandererMid motion={motion} isDay={isDay} />
        {weeds
          .filter((weed) => weed.dune === 'mid')
          .map((weed) => (
            <TumbleweedSprite key={weed.id} weed={weed} motion={motion} onGone={removeTumbleweed} />
          ))}
      </div>

      <div ref={nearLayerRef} data-testid="wanderer-layer-near" className="absolute inset-0 z-[3]">
        <svg
          viewBox="0 0 400 108"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute bottom-0 left-[-5%] z-[3] h-[108px] w-[110%] fill-[var(--w-dune-near)]"
        >
          <path d={NEAR_DUNE} />
        </svg>
        <WandererNear motion={motion} isDay={isDay} />
        {weeds
          .filter((weed) => weed.dune === 'near')
          .map((weed) => (
            <TumbleweedSprite key={weed.id} weed={weed} motion={motion} onGone={removeTumbleweed} />
          ))}
      </div>

      <canvas ref={sandCanvasRef} className="absolute inset-0 z-[4] h-full w-full" />
    </div>
  )
}
