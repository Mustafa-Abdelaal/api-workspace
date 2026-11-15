import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { DUNES, duneTop } from '@/lib/loginDunes'
import { useRecurringRun } from '@/hooks/useRecurringRun'

/**
 * The Wanderer (desert) scenery, LOGIN-STAGE-MOTION slice d (ADR-023 §3.8). `WandererBackdrop`
 * puts each layer between its dunes: the sky in front of the far dune's horizon, then the far,
 * mid and near dunes' objects, each in front of its own dune and behind the next one, so their
 * feet sink into the sand. The objects stand at fixed spots; the numbers in their classes are
 * `duneTop()` of their dune at that spot, minus how far they sink in. With `motion` off
 * (reduced motion) everything stands still and nothing roams across the scene.
 */

interface LayerProps {
  motion: boolean
}

interface DayLayerProps extends LayerProps {
  /** The sun is up (the cacti flower); at night the campfire is lit. */
  isDay: boolean
}

const BROWN = '#6E4423'
const DARK_BROWN = '#5A3519'
const WOOD = '#8A5A2E'

/* ---------------------------------------------------------------- sky */

function Vulture({ className, size, motion }: { className: string; size: string; motion: boolean }) {
  return (
    <div className={cn('absolute', className)}>
      <svg viewBox="0 0 24 8" className={cn(size, motion && 'animate-[scenery-flap_1.4s_ease-in-out_infinite]')} fill="none" stroke="#3A2313" strokeWidth="1.5">
        <path d="M1 6 Q6 0 12 5 Q18 0 23 6" />
      </svg>
    </div>
  )
}

/** Two vultures circling high over the right of the scene. */
export function WandererSky({ motion }: LayerProps) {
  return (
    <div data-scenery="vultures" className="absolute left-[76%] top-[130px] z-[3]">
      <div className={cn(motion && 'animate-[scenery-orbit-x_12s_ease-in-out_infinite_alternate]')}>
        <div className={cn(motion && 'animate-[scenery-orbit-y_12s_ease-in-out_-6s_infinite_alternate]')}>
          <Vulture className="left-0 top-0" size="w-[26px]" motion={motion} />
        </div>
      </div>
      <div className={cn('absolute left-6 top-4', motion && 'animate-[scenery-orbit-x_15.5s_ease-in-out_-4s_infinite_alternate-reverse]')}>
        <div className={cn(motion && 'animate-[scenery-orbit-y_15.5s_ease-in-out_-11.75s_infinite_alternate-reverse]')}>
          <Vulture className="left-0 top-0" size="w-[20px]" motion={motion} />
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- far dune */

/** A ranch windmill on the far dune, its blades turning. Feet at `duneTop(far, 0.22)` − 6. */
function Windmill({ motion }: LayerProps) {
  return (
    <svg
      data-scenery="windmill"
      viewBox="0 0 64 120"
      className="absolute bottom-[109px] left-[20%] z-[3] w-[58px] opacity-80"
      fill="none"
      stroke={BROWN}
    >
      <path d="M22 120 L30 40 M42 120 L34 40 M24 100 L40 80 M40 100 L24 80 M26 76 L38 58 M38 76 L26 58" strokeWidth="1.6" />
      <rect x="27" y="37" width="10" height="3" fill={BROWN} />
      <path d="M32 30 L56 30 M50 24 L60 26 L60 34 L50 36 Z" strokeWidth="1.6" fill={WOOD} />
      <g className={cn('origin-center [transform-box:fill-box]', motion && 'animate-[spin-slow_7s_linear_infinite]')}>
        <circle cx="32" cy="30" r="19" strokeWidth="1" />
        {Array.from({ length: 12 }, (_, i) => (
          <rect key={i} x="30.8" y="11" width="2.4" height="17" fill={WOOD} stroke="none" transform={`rotate(${i * 30} 32 30)`} />
        ))}
        <circle cx="32" cy="30" r="3" fill={BROWN} />
      </g>
    </svg>
  )
}

/**
 * A path across the stage along a dune's top: x as a fraction of the stage, y lifted to the
 * sand. `startPx` and `endPx` shift the two ends by fixed pixels (eased in between), so an
 * object of fixed width starts and ends fully off screen at any stage width.
 */
function alongDune(dune: keyof typeof DUNES, from: number, to: number, steps: number, sink: number, startPx = 0, endPx = 0): Keyframe[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const f = from + (to - from) * t
    const shift = startPx + (endPx - startPx) * t
    const lift = duneTop(DUNES[dune], Math.max(0, Math.min(1, f))) - sink
    return { transform: `translate(calc(${(f * 100).toFixed(2)}% + ${shift.toFixed(1)}px), ${(-lift).toFixed(1)}px)` }
  })
}

// The tracks are full-stage-width boxes, so a translate in % is a fraction of the stage.
// The track waits hidden (opacity-0) between runs; every frame of a run shows it. The rider is
// 54px wide: it enters 10px past the right edge and leaves 10px past the left one.
const RIDER_PATH = alongDune('far', 1.02, -0.02, 14, 5, 10, -64).map((frame) => ({ ...frame, opacity: 1 }))
const RIDER_TIMING = { first: 1500, minGap: 9000, maxGap: 16000 }
function riderRun(el: HTMLDivElement): Animation {
  return el.animate(RIDER_PATH, { duration: 15000, easing: 'linear' })
}

/** The Pony Express rider (the first postboy, orange mail bag), galloping along the far ridge now and then. */
function Rider({ motion }: LayerProps) {
  const track = useRef<HTMLDivElement>(null)
  useRecurringRun(track, riderRun, RIDER_TIMING, motion)
  if (!motion) return null
  return (
    <div ref={track} data-scenery="rider" className="absolute inset-x-0 bottom-0 z-[3] h-0 opacity-0">
      <svg viewBox="0 -4 60 48" className="absolute bottom-0 left-0 w-[54px]" fill={DARK_BROWN} stroke={DARK_BROWN} strokeLinecap="round">
        <ellipse cx="32" cy="24" rx="15" ry="7" stroke="none" />
        <path d="M20 22 L13 11 L18 9 L24 19 Z M13 11 L6 14 L7 17 L15 14 Z M46 22 Q54 22 55 30 Q50 26 46 25 Z" stroke="none" />
        <g strokeWidth="2.2" className="animate-[scenery-gallop_360ms_linear_infinite]">
          <path d="M22 29 L18 40 M26 29 L28 40 M38 29 L34 40 M42 29 L46 40" />
        </g>
        <g strokeWidth="2.2" className="animate-[scenery-gallop_360ms_linear_infinite_reverse]">
          <path d="M22 29 L25 40 M26 29 L20 40 M38 29 L43 40 M42 29 L36 40" />
        </g>
        <path d="M30 17 L33 6 L37 7 L35 18 Z" stroke="none" />
        <circle cx="35" cy="3.6" r="2.4" stroke="none" />
        <rect x="30.5" y="1.2" width="9.5" height="1.3" stroke="none" />
        <rect x="33" y="-1.6" width="5" height="3" rx="1" stroke="none" />
        <rect x="36" y="15" width="6" height="5" rx="1" fill="#C2410C" stroke="none" />
      </svg>
    </div>
  )
}

export function WandererFar({ motion }: LayerProps) {
  return (
    <>
      <Windmill motion={motion} />
      <Rider motion={motion} />
    </>
  )
}

/* ---------------------------------------------------------------- mid dune */

// Telegraph poles stand on the mid dune; the drawing is 1000 × 200 stretched over the stage
// width, so x is the stage fraction × 1000 and y is px from the drawing's top.
const POLE_HEIGHT = 66
const POLES = [0.66, 0.78, 0.9, 1.02].map((p) => ({
  x: p * 1000,
  y: 200 - duneTop(DUNES.mid, Math.min(p, 1)) + 4 - POLE_HEIGHT,
}))

function wireBetweenPoles(dy: number): string {
  return POLES.slice(1)
    .map((pole, i) => {
      const prev = POLES[i]
      const sag = Math.max(prev.y, pole.y) + dy + 14
      return `${i === 0 ? `M ${prev.x} ${prev.y + dy} ` : ''}Q ${(prev.x + pole.x) / 2} ${sag} ${pole.x} ${pole.y + dy}`
    })
    .join(' ')
}

// The upper wire comes in from the left over the dune, so the request has somewhere to run from.
const UPPER_WIRE = `M 560 ${POLES[0].y + 18} Q 610 ${POLES[0].y + 24} ${POLES[0].x} ${POLES[0].y + 2} ${wireBetweenPoles(2).replace(/^M [^Q]+/, '')}`
const LOWER_WIRE = wireBetweenPoles(6)

/** A telegraph line on the mid dune; a glowing "request" runs along the wire every few seconds. */
function Telegraph({ motion }: LayerProps) {
  return (
    <svg
      data-scenery="telegraph"
      viewBox="0 0 1000 200"
      preserveAspectRatio="none"
      className="absolute bottom-0 left-0 z-[3] h-[200px] w-full"
      fill="none"
    >
      {POLES.map((pole) => (
        <g key={pole.x} fill={DARK_BROWN}>
          <rect x={pole.x - 1.5} y={pole.y} width="3" height={POLE_HEIGHT + 4} />
          <rect x={pole.x - 12} y={pole.y + 1} width="24" height="2.4" />
          <rect x={pole.x - 11} y={pole.y - 2} width="2" height="3" fill="#E8DCC4" />
          <rect x={pole.x + 9} y={pole.y - 2} width="2" height="3" fill="#E8DCC4" />
        </g>
      ))}
      <path d={UPPER_WIRE} stroke={DARK_BROWN} strokeWidth="0.8" />
      <path d={LOWER_WIRE} stroke={DARK_BROWN} strokeWidth="0.6" opacity="0.8" />
      {/* SVG's own path motion: it follows the wire inside the stretched drawing, which a CSS
          offset-path can't. Runs for the first 45% of each 6s, then waits. */}
      {motion && (
        <circle data-scenery="telegraph-request" r="2.6" fill="#FFF4C2">
          <animateMotion dur="6s" repeatCount="indefinite" path={UPPER_WIRE} keyPoints="0;1;1" keyTimes="0;0.45;1" calcMode="linear" />
          <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.45;0.47;1" dur="6s" repeatCount="indefinite" />
        </circle>
      )}
    </svg>
  )
}

/** A saguaro; it flowers in the daytime. */
function Saguaro({ className, isDay }: { className: string; isDay: boolean }) {
  return (
    <svg data-scenery="saguaro" viewBox="0 0 40 80" className={cn('absolute z-[3]', className)} fill="#6B7A3A" stroke="#4A5526" strokeWidth="1">
      <rect x="15" y="4" width="10" height="78" rx="5" />
      <path d="M15 44 L9 44 Q5 44 5 40 L5 22 Q5 18 8.5 18 Q12 18 12 22 L12 37 L15 37 Z" />
      <path d="M25 34 L31 34 Q35 34 35 30 L35 14 Q35 10 31.5 10 Q28 10 28 14 L28 27 L25 27 Z" />
      <path d="M20 8 L20 78 M17.5 10 L17.5 78 M22.5 10 L22.5 78" strokeWidth="0.5" opacity="0.6" />
      {isDay && <circle data-scenery="saguaro-flower" cx="20" cy="4" r="2.6" fill="#F9A8D4" stroke="#DB2777" strokeWidth="0.5" />}
    </svg>
  )
}

const DUST_PATH = alongDune('mid', 0.64, 1.06, 10, 8).map((frame, i, all) => ({
  ...frame,
  opacity: i === 0 || i === all.length - 1 ? 0 : 0.8,
}))
const DUST_TIMING = { first: 4000, minGap: 10000, maxGap: 18000 }
function dustRun(el: HTMLDivElement): Animation {
  return el.animate(DUST_PATH, { duration: 11000, easing: 'linear' })
}
// Each ring swirls a little behind the one above it, so the column twists.
const DUST_RING_DELAYS = [
  '[animation-delay:0ms]',
  '[animation-delay:-90ms]',
  '[animation-delay:-180ms]',
  '[animation-delay:-270ms]',
  '[animation-delay:-360ms]',
  '[animation-delay:-450ms]',
  '[animation-delay:-540ms]',
  '[animation-delay:-630ms]',
  '[animation-delay:-720ms]',
]

/** A dust devil crossing the mid dune now and then. */
function DustDevil({ motion }: LayerProps) {
  const track = useRef<HTMLDivElement>(null)
  useRecurringRun(track, dustRun, DUST_TIMING, motion)
  if (!motion) return null
  return (
    <div ref={track} data-scenery="dust-devil" className="absolute inset-x-0 bottom-0 z-[3] h-0 opacity-0">
      <svg viewBox="0 0 44 74" className="absolute bottom-0 left-0 w-[44px]" fill="none" stroke="rgba(255,240,215,.75)" strokeWidth="1.4">
        {DUST_RING_DELAYS.map((delay, i) => (
          <ellipse
            key={delay}
            cx="22"
            cy={8 + i * 7.5}
            rx={19 - i * 1.9}
            ry={3 - i * 0.15}
            className={cn('animate-[scenery-swirl_420ms_ease-in-out_infinite_alternate]', delay)}
          />
        ))}
      </svg>
    </div>
  )
}

export function WandererMid({ motion, isDay }: DayLayerProps) {
  return (
    <>
      <Telegraph motion={motion} />
      {/* Feet at duneTop(mid, 0.82) − 6. */}
      <Saguaro className="bottom-[85px] left-[80%] w-[34px]" isDay={isDay} />
      <DustDevil motion={motion} />
    </>
  )
}

/* ---------------------------------------------------------------- near dune */

/** A signpost: "200 OK", "404 mi", "localhost:8000". Feet at duneTop(near, 0.74) − 8. */
function Signpost() {
  return (
    <svg data-scenery="signpost" viewBox="0 0 76 84" className="absolute bottom-[23px] left-[71%] z-[3] w-[84px]">
      <rect x="35" y="4" width="4.5" height="80" fill={BROWN} />
      <g className="font-login-hud" fontSize="7" fill="#3A2313" fontWeight="700">
        <g transform="rotate(-4 38 12)">
          <path d="M6 6 H62 L70 12 L62 18 H6 Z" fill="#B07A45" stroke={BROWN} />
          <text x="12" y="14.5">200 OK</text>
        </g>
        <g transform="rotate(5 38 30)">
          <path d="M70 24 H14 L6 30 L14 36 H70 Z" fill="#B07A45" stroke={BROWN} />
          <text x="20" y="32.5">404 mi</text>
        </g>
        <g transform="rotate(-2 38 48)">
          <rect x="10" y="42" width="56" height="12" fill="#A0743F" stroke={BROWN} />
          <text x="13" y="50.5" fontSize="5.6">localhost:8000</text>
        </g>
      </g>
    </svg>
  )
}

/** A longhorn skull half in the sand. Feet at duneTop(near, 0.29) − 10. */
function Skull() {
  return (
    <svg
      data-scenery="skull"
      viewBox="0 0 56 26"
      className="absolute bottom-[58px] left-[27%] z-[3] w-[50px]"
      fill="#F3E6CF"
      stroke="#B39A78"
      strokeWidth="0.8"
    >
      <path d="M2 8 Q14 15 22 10 L22 13.5 Q12 18 2 8 Z M54 8 Q42 15 34 10 L34 13.5 Q44 18 54 8 Z" />
      <path d="M22 8 Q28 3 34 8 L33 19 Q28 25 23 19 Z" />
      <ellipse cx="25.6" cy="12" rx="1.7" ry="2.1" fill={DARK_BROWN} stroke="none" />
      <ellipse cx="30.4" cy="12" rx="1.7" ry="2.1" fill={DARK_BROWN} stroke="none" />
      <path d="M27 18.5 L28 20 L29 18.5" stroke={DARK_BROWN} fill="none" />
    </svg>
  )
}

const SMOKE_PUFFS = [
  'animate-[scenery-smoke_3s_ease-out_infinite]',
  'animate-[scenery-smoke_3s_ease-out_1s_infinite]',
  'animate-[scenery-smoke_3s_ease-out_2s_infinite]',
]

/** A campfire, lit only at night: flames, a glow and rising smoke. Feet at duneTop(near, 0.87) − 8. */
function Campfire({ motion, isDay }: DayLayerProps) {
  const lit = !isDay
  return (
    <div data-scenery="campfire" className="absolute bottom-[12px] left-[85%] z-[3] w-[40px]">
      {lit && (
        <>
          <div
            data-scenery="campfire-glow"
            className={cn(
              'absolute -left-[50px] -top-[40px] h-[140px] w-[140px] rounded-full opacity-70 [background:radial-gradient(circle,rgba(255,170,60,.55),rgba(255,120,40,0)_65%)]',
              motion && 'animate-[scenery-glow_1.3s_ease-in-out_infinite_alternate]',
            )}
          />
          {motion &&
            SMOKE_PUFFS.map((puff) => (
              <span key={puff} className={cn('absolute left-[16px] top-[6px] h-2.5 w-2.5 rounded-full bg-[rgba(90,80,90,.6)] opacity-0', puff)} />
            ))}
        </>
      )}
      <svg viewBox="0 0 40 40" className="relative">
        {lit && (
          <>
            <path
              d="M20 34 C10 28 14 18 20 6 C26 18 30 28 20 34 Z"
              fill="#FB923C"
              className={cn('origin-bottom [transform-box:fill-box]', motion && 'animate-[scenery-flicker_0.7s_ease-in-out_infinite]')}
            />
            <path
              d="M20 34 C14 30 16 24 20 15 C24 24 26 30 20 34 Z"
              fill="#FDE68A"
              className={cn('origin-bottom [transform-box:fill-box]', motion && 'animate-[scenery-flicker_0.9s_ease-in-out_infinite_reverse]')}
            />
          </>
        )}
        <rect x="6" y="32" width="28" height="4" rx="2" fill={DARK_BROWN} transform="rotate(14 20 34)" />
        <rect x="6" y="32" width="28" height="4" rx="2" fill={BROWN} transform="rotate(-14 20 34)" />
      </svg>
    </div>
  )
}

export function WandererNear({ motion, isDay }: DayLayerProps) {
  return (
    <>
      {/* Feet at duneTop(near, 0.08) − 6. */}
      <Saguaro className="bottom-[52px] left-[6%] w-[46px]" isDay={isDay} />
      <Signpost />
      <Skull />
      <Campfire motion={motion} isDay={isDay} />
    </>
  )
}
