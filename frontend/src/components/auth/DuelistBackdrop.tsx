import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useStagePointer } from '@/hooks/useStagePointer'
import { createParallax, resetParallax, startSceneLoop } from '@/lib/sceneLoop'
import { DuelistRequestLog, DuelistScenery } from '@/components/auth/DuelistScenery'

const STAR_COUNT = 190
/** One star in this many twinkles; each animated star is a layer the browser composites every frame. */
const TWINKLE_EVERY = 8
const TUNNEL_STAR_COUNT = 260
const CORNERS = ['tl', 'tr', 'bl', 'br'] as const
// How far the scenery travels across the screen width (px). Only the scenery moves: the field
// (grid, rings, stars) sits under the warp canvas, whose trail fill hides it after a few frames.
const SCENERY_DEPTH = 16

interface TunnelStar {
  angle: number
  dist: number
  speed: number
}

// Generated once per page load, at module scope — random values can't be produced during
// render (React purity), and a stable field across remounts is indistinguishable to the eye.
const STARS = Array.from({ length: STAR_COUNT }, () => ({
  size: 1 + Math.random() * 1.8,
  left: Math.random() * 100,
  top: Math.random() * 100,
  duration: 0.9 + Math.random() * 1.6,
  delay: Math.random() * 3,
}))

interface Comet {
  x: number
  y: number
  vx: number
  vy: number
  age: number
}

function setupCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const parent = canvas.parentElement
  if (!parent) return null
  // A soft star tunnel: drawing it above 1x costs up to four times the pixels for no visible gain.
  const dpr = 1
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
 * Duelist (dark theme) login backdrop — "space" (ADR-023 §3.5). Hex-grid + nebula + summoning
 * rings + starfield are CSS/SVG; the warp tunnel and comets are a canvas + rAF loop, cleaned
 * up on unmount so nothing leaks across route changes. Constellation-line overlays and
 * ripple/shockwave pulses were explicitly tried and rejected (ADR-023 §5) — do not re-add them.
 * `warp` races the tunnel while the sign-in light swells over the screen (ADR-023 §3.7).
 *
 * The scenery (ADR-023 §3.8) sits above the warp canvas, whose trail fill would paint over
 * anything below it. The warp loop, the scene's one loop, also moves the scenery a few pixels
 * against the pointer; it pauses while the tab is hidden.
 */
export function DuelistBackdrop({ warp = false }: { warp?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneryLayerRef = useRef<HTMLDivElement>(null)
  const prefersReducedMotion = usePrefersReducedMotion()
  const motion = !prefersReducedMotion
  const pointer = useStagePointer(motion)
  // Read by the running loop each frame, so turning it on doesn't restart the canvas.
  const warpRef = useRef(warp)
  useEffect(() => {
    warpRef.current = warp
  }, [warp])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const setup = setupCanvas(canvas)
    if (!setup) return
    const { ctx, width, height } = setup

    const centerX = width / 2
    const centerY = height * 0.3
    const maxDist = Math.max(width, height) * 0.85

    const tunnelStars: TunnelStar[] = Array.from({ length: TUNNEL_STAR_COUNT }, () => ({
      angle: Math.random() * Math.PI * 2,
      dist: Math.random() * maxDist,
      speed: 3 + Math.random() * 7,
    }))

    const comets: Comet[] = []
    let speedFactor = 1
    let cometTimeoutId: number | undefined
    const layers = [{ el: sceneryLayerRef.current, depth: SCENERY_DEPTH }]
    const parallax = createParallax()

    function spawnComet() {
      const edge = Math.floor(Math.random() * 4)
      const speed = 9 + Math.random() * 7
      let x: number
      let y: number
      let vx: number
      let vy: number
      if (edge === 0) {
        x = Math.random() * width
        y = -20
        vx = (Math.random() - 0.5) * 4
        vy = speed
      } else if (edge === 1) {
        x = width + 20
        y = Math.random() * height
        vx = -speed
        vy = (Math.random() - 0.5) * 4
      } else if (edge === 2) {
        x = Math.random() * width
        y = height + 20
        vx = (Math.random() - 0.5) * 4
        vy = -speed
      } else {
        x = -20
        y = Math.random() * height
        vx = speed
        vy = (Math.random() - 0.5) * 4
      }
      if (!document.hidden) comets.push({ x, y, vx, vy, age: 0 })
      cometTimeoutId = window.setTimeout(spawnComet, 6000 + Math.random() * 5000)
    }

    /** Draws the tunnel `steps` animation frames further on; the trail fades by as many frames. */
    function drawFrame(steps = 1) {
      ctx.fillStyle = `rgba(4,6,13,${1 - 0.7 ** steps})`
      ctx.fillRect(0, 0, width, height)

      // Eases toward 9× while the sign-in light swells, back to 1× otherwise.
      speedFactor += ((warpRef.current ? 9 : 1) - speedFactor) * (1 - 0.92 ** steps)
      for (const star of tunnelStars) {
        let prevDist = star.dist
        star.dist += star.speed * speedFactor * steps
        if (star.dist > maxDist) {
          star.dist = 0
          star.angle = Math.random() * Math.PI * 2
          star.speed = 3 + Math.random() * 7
          prevDist = 0
        }
        const x1 = centerX + Math.cos(star.angle) * prevDist
        const y1 = centerY + Math.sin(star.angle) * prevDist
        const x2 = centerX + Math.cos(star.angle) * star.dist
        const y2 = centerY + Math.sin(star.angle) * star.dist
        const t = star.dist / maxDist
        ctx.strokeStyle = `rgba(140,225,255,${0.15 + t * 0.75})`
        ctx.lineWidth = 0.5 + t * 2.4
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
      }

      for (let i = comets.length - 1; i >= 0; i--) {
        const comet = comets[i]
        const prevX = comet.x
        const prevY = comet.y
        comet.x += comet.vx * steps
        comet.y += comet.vy * steps
        comet.age += steps
        ctx.strokeStyle = 'rgba(230,250,255,0.9)'
        ctx.lineWidth = 2.4
        ctx.beginPath()
        ctx.moveTo(prevX, prevY)
        ctx.lineTo(comet.x, comet.y)
        ctx.stroke()
        ctx.fillStyle = 'rgba(255,255,255,0.95)'
        ctx.beginPath()
        ctx.arc(comet.x, comet.y, 1.8, 0, Math.PI * 2)
        ctx.fill()
        if (comet.x < -40 || comet.x > width + 40 || comet.y < -40 || comet.y > height + 40 || comet.age > 500) {
          comets.splice(i, 1)
        }
      }
    }

    if (prefersReducedMotion) {
      drawFrame() // one still frame
      return
    }

    // The tunnel redraws the whole stage, so it runs on every second frame and moves twice as far.
    let drawn = false
    const stopLoop = startSceneLoop(() => {
      drawn = !drawn
      if (drawn) drawFrame(2)
      parallax(layers, pointer.current)
    })
    cometTimeoutId = window.setTimeout(spawnComet, 3000 + Math.random() * 3000)

    return () => {
      stopLoop()
      resetParallax(layers)
      if (cometTimeoutId !== undefined) window.clearTimeout(cometTimeoutId)
    }
  }, [prefersReducedMotion, pointer])

  return (
    <div
      aria-hidden
      data-testid="duelist-backdrop"
      className="absolute inset-0 z-[1] [background:radial-gradient(circle_at_50%_34%,var(--d-bg1)_0%,var(--d-bg0)_70%)]"
    >
      {/* Deepest layer: hex-grid texture — "field" texture instead of an empty gradient
          (ADR-023 §3.5, fixed the explicit "it's really bare!!" complaint). */}
      <div
        className="absolute inset-0 z-0 opacity-[0.14] [background-image:repeating-linear-gradient(60deg,rgba(99,230,255,.5)_0_1px,transparent_1px_46px),repeating-linear-gradient(-60deg,rgba(99,230,255,.5)_0_1px,transparent_1px_46px),repeating-linear-gradient(0deg,rgba(99,230,255,.35)_0_1px,transparent_1px_46px)]"
      />

      {/* Nebula blobs — slow independent drift per blob. The gradient alone makes them soft: no
          blur or blend mode on a layer that moves (DESIGN.md "Motion budget"). */}
      <div
        className={cn(
          'absolute left-[-8%] top-[4%] z-0 h-[340px] w-[340px] rounded-full [background:radial-gradient(circle,rgba(99,230,255,.24),transparent_70%)]',
          !prefersReducedMotion && 'animate-[nebula-drift-a_70s_ease-in-out_infinite_alternate]',
        )}
      />
      <div
        className={cn(
          'absolute bottom-[2%] right-[-10%] z-0 h-[280px] w-[280px] rounded-full [background:radial-gradient(circle,rgba(150,110,255,.2),transparent_70%)]',
          !prefersReducedMotion && 'animate-[nebula-drift-b_85s_ease-in-out_infinite_alternate]',
        )}
      />
      <div
        className={cn(
          'absolute left-[55%] top-[40%] z-0 h-[220px] w-[220px] rounded-full [background:radial-gradient(circle,rgba(99,230,255,.14),transparent_70%)]',
          !prefersReducedMotion && 'animate-[nebula-drift-a_95s_ease-in-out_infinite_alternate-reverse]',
        )}
      />

      {/* Summoning rings — Master Duel HUD dressing. */}
      <svg
        viewBox="0 0 200 200"
        aria-hidden
        className={cn(
          'absolute -bottom-[70px] -right-[70px] z-[1] h-[400px] w-[400px] opacity-[0.24]',
          !prefersReducedMotion && 'animate-[spin-slow_100s_linear_infinite]',
        )}
      >
        <circle cx="100" cy="100" r="90" fill="none" stroke="#63E6FF" strokeWidth="1.5" strokeDasharray="2 10" />
        <circle cx="100" cy="100" r="70" fill="none" stroke="#63E6FF" strokeWidth="1" />
        <polygon points="100,20 165,60 165,140 100,180 35,140 35,60" fill="none" stroke="#63E6FF" strokeWidth="1" />
      </svg>
      <svg
        viewBox="0 0 200 200"
        aria-hidden
        className={cn(
          'absolute -left-[80px] -top-[60px] z-[1] h-[260px] w-[260px] opacity-[0.16]',
          !prefersReducedMotion && 'animate-[spin-slow_140s_linear_infinite_reverse]',
        )}
      >
        <circle cx="100" cy="100" r="85" fill="none" stroke="#63E6FF" strokeWidth="1.5" strokeDasharray="3 8" />
        <circle cx="100" cy="100" r="55" fill="none" stroke="#63E6FF" strokeWidth="1" />
      </svg>

      {/* Deep starfield — deliberately dense/fast twinkle per explicit request (ADR-023 §3.5). */}
      <div aria-hidden data-testid="duelist-starfield" className="absolute inset-0 z-[1]">
        {STARS.map((star, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-[#63E6FF]"
            style={{
              width: star.size,
              height: star.size,
              left: `${star.left}%`,
              top: `${star.top}%`,
              opacity: prefersReducedMotion || i % TWINKLE_EVERY ? 0.6 : undefined,
              animation:
                prefersReducedMotion || i % TWINKLE_EVERY
                  ? undefined
                  : `bolt-twinkle ${star.duration}s steps(5) infinite`,
              animationDelay: prefersReducedMotion || i % TWINKLE_EVERY ? undefined : `${star.delay}s`,
            }}
          />
        ))}
      </div>

      {/* Warp tunnel + comets — canvas, own rAF loop. */}
      <canvas ref={canvasRef} className="absolute inset-0 z-[2] h-full w-full" />

      {/* Scenery, above the canvas (its trail fill would cover it) and moving with the parallax. */}
      <div ref={sceneryLayerRef} data-testid="duelist-layer-scenery" className="absolute inset-0 z-[2]">
        <DuelistScenery motion={motion} />
      </div>

      {/* Holographic sweep. */}
      <div
        aria-hidden
        className={cn(
          'absolute -top-[20%] left-[-60%] z-[2] h-[140%] w-[36%] rotate-[8deg] [background:linear-gradient(100deg,transparent,rgba(153,230,255,.11),transparent)]',
          !prefersReducedMotion && 'animate-[holo-sweep_13s_ease-in-out_infinite]',
        )}
      />

      {/* Gold HUD corner brackets. */}
      {CORNERS.map((corner) => (
        <div
          key={corner}
          aria-hidden
          className={cn(
            'absolute z-[5] h-[30px] w-[30px] border-[var(--d-gold)]',
            corner === 'tl' && 'left-3.5 top-3.5 border-l-2 border-t-2',
            corner === 'tr' && 'right-3.5 top-3.5 border-r-2 border-t-2',
            corner === 'bl' && 'bottom-3.5 left-3.5 border-b-2 border-l-2',
            corner === 'br' && 'bottom-3.5 right-3.5 border-b-2 border-r-2',
          )}
        />
      ))}

      <DuelistRequestLog motion={motion} />
    </div>
  )
}
