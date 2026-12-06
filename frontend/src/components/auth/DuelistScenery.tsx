import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { useRecurringRun } from '@/hooks/useRecurringRun'

/**
 * The Duelist (space) scenery, LOGIN-STAGE-MOTION slice d (ADR-023 §3.8). `DuelistBackdrop`
 * mounts it above the warp canvas: the canvas paints a dark trail fill every frame, which would
 * cover anything beneath it. The whale is an outline and dots only (no constellation lines,
 * ADR-023 §5). With `motion` off (reduced motion) the objects stand still and nothing roams.
 */

interface SceneryProps {
  motion: boolean
}

/* ---------------------------------------------------------------- planet */

const BAND_COLOURS = ['#2B3E66', '#3B2A6B', '#1E5470', '#4B3A8C', '#203A5E', '#5A3F86', '#1B4A66', '#33507F']
const BANDS = Array.from({ length: 16 }, (_, i) => ({ y: 58 + i * 14, fill: BAND_COLOURS[i % BAND_COLOURS.length], skew: i % 2 ? 8 : -6 }))
// Solid bands look the same wherever they slide, so storms ride on them to show the drift. Each
// storm repeats every 300 units, the drift's length, so the loop has no seam.
const STORMS = [
  { x: 40, y: 128, rx: 22, ry: 6, fill: 'rgba(10,14,40,.55)' },
  { x: 150, y: 186, rx: 30, ry: 7, fill: 'rgba(232,196,104,.28)' },
  { x: 235, y: 232, rx: 16, ry: 5, fill: 'rgba(99,230,255,.22)' },
].flatMap((storm) => [0, 300, 600].map((dx) => ({ ...storm, x: storm.x + dx })))

/** A ringed planet in the bottom-left corner, its bands drifting. */
function Planet({ motion }: SceneryProps) {
  return (
    <svg data-scenery="planet" viewBox="0 0 340 340" className="absolute -bottom-[110px] -left-[120px] w-[360px] opacity-90">
      <defs>
        <clipPath id="login-planet">
          <circle cx="170" cy="170" r="112" />
        </clipPath>
        <clipPath id="login-planet-ring-front">
          <rect x="-40" y="170" width="420" height="200" />
        </clipPath>
        <radialGradient id="login-planet-shade" cx="0.3" cy="0.3" r="0.9">
          <stop offset="0.45" stopColor="rgba(4,6,13,0)" />
          <stop offset="1" stopColor="rgba(4,6,13,.85)" />
        </radialGradient>
      </defs>
      <g transform="rotate(-18 170 170)">
        <ellipse cx="170" cy="170" rx="176" ry="36" fill="none" stroke="rgba(232,196,104,.45)" strokeWidth="7" />
        <ellipse cx="170" cy="170" rx="150" ry="28" fill="none" stroke="rgba(99,230,255,.3)" strokeWidth="3" />
      </g>
      <g clipPath="url(#login-planet)">
        <g className={cn(motion && 'animate-[scenery-bands_80s_linear_infinite]')}>
          {BANDS.map((band) => (
            <rect key={band.y} x={-40} y={band.y} width={760} height={14} fill={band.fill} transform={`skewX(${band.skew})`} />
          ))}
          {STORMS.map((storm) => (
            <ellipse key={`${storm.x}-${storm.y}`} data-scenery="planet-storm" cx={storm.x} cy={storm.y} rx={storm.rx} ry={storm.ry} fill={storm.fill} />
          ))}
        </g>
        <circle cx="170" cy="170" r="112" fill="url(#login-planet-shade)" />
      </g>
      <circle cx="170" cy="170" r="112" fill="none" stroke="rgba(99,230,255,.35)" strokeWidth="1.2" />
      {/* The ring's near half, drawn again over the planet. */}
      <g transform="rotate(-18 170 170)" clipPath="url(#login-planet-ring-front)">
        <ellipse cx="170" cy="170" rx="176" ry="36" fill="none" stroke="rgba(232,196,104,.55)" strokeWidth="7" />
        <ellipse cx="170" cy="170" rx="150" ry="28" fill="none" stroke="rgba(99,230,255,.4)" strokeWidth="3" />
      </g>
    </svg>
  )
}

/* ---------------------------------------------------------------- black hole */

/** A black hole with its accretion disk flowing round it. */
function BlackHole({ motion }: SceneryProps) {
  const flow = cn(motion && 'animate-[scenery-flow_2.6s_linear_infinite]')
  return (
    <svg data-scenery="black-hole" viewBox="0 0 140 80" className="absolute left-[26%] top-[6%] w-[150px]">
      <defs>
        <linearGradient id="login-disk" x1="0" x2="1">
          <stop offset="0" stopColor="#63E6FF" />
          <stop offset="0.5" stopColor="#FCE7A8" />
          <stop offset="1" stopColor="#E8C468" />
        </linearGradient>
        <clipPath id="login-disk-front">
          <rect x="0" y="40" width="140" height="40" />
        </clipPath>
        <filter id="login-disk-blur">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>
      <circle cx="70" cy="40" r="26" fill="none" stroke="rgba(232,196,104,.18)" strokeWidth="6" filter="url(#login-disk-blur)" />
      <ellipse cx="70" cy="40" rx="58" ry="13" fill="none" stroke="url(#login-disk)" strokeWidth="5" strokeDasharray="20 8" filter="url(#login-disk-blur)" className={cn('fx-lite-filter', flow)} />
      <circle cx="70" cy="40" r="17.5" fill="none" stroke="#FCE7A8" strokeWidth="1.6" />
      <circle cx="70" cy="40" r="16" fill="#000" />
      <g clipPath="url(#login-disk-front)">
        <ellipse cx="70" cy="40" rx="58" ry="13" fill="none" stroke="url(#login-disk)" strokeWidth="5" strokeDasharray="20 8" className={flow} />
      </g>
    </svg>
  )
}

/* ---------------------------------------------------------------- station */

/** A space station drifting across the top, its lights blinking. */
function Station({ motion }: SceneryProps) {
  return (
    // The track is the stage's width, so its translate in % is a fraction of the stage.
    <div data-scenery="station" className={cn('absolute inset-x-0 top-[9%]', motion && 'animate-[scenery-drift-across_70s_linear_-21s_infinite]')}>
      <svg viewBox="0 0 110 50" className={cn('absolute w-[110px] -rotate-6', motion ? 'left-0' : 'left-[70%]')}>
        <g fill="#1E3A6B" stroke="rgba(99,230,255,.6)" strokeWidth="0.8">
          <rect x="2" y="19" width="26" height="12" />
          <rect x="82" y="19" width="26" height="12" />
          <path d="M8.5 19 V31 M15 19 V31 M21.5 19 V31 M88.5 19 V31 M95 19 V31 M101.5 19 V31" />
          <rect x="28" y="24" width="54" height="2" />
        </g>
        <ellipse
          cx="55"
          cy="25"
          rx="22"
          ry="8"
          fill="none"
          stroke="rgba(99,230,255,.75)"
          strokeWidth="3"
          strokeDasharray="6 4"
          className={cn(motion && 'animate-[scenery-torus_4s_linear_infinite]')}
        />
        <circle cx="55" cy="25" r="6" fill="#2B3E66" stroke="#63E6FF" strokeWidth="1" />
        <circle cx="2" cy="25" r="1.6" fill="#FF4D4D" className={cn(motion && 'animate-[scenery-blink_1.4s_linear_infinite]')} />
        <circle cx="108" cy="25" r="1.6" fill="#4DFF88" className={cn(motion && 'animate-[scenery-blink_1.4s_linear_0.7s_infinite]')} />
      </svg>
    </div>
  )
}

/* ---------------------------------------------------------------- duel cards */

const CARDS = [
  { place: 'left-[19%] top-[44%]', spin: 'animate-[scenery-card-spin_19s_linear_infinite]' },
  { place: 'left-[77%] top-[36%]', spin: 'animate-[scenery-card-spin_23s_linear_-6s_infinite]' },
  { place: 'left-[28%] top-[68%]', spin: 'animate-[scenery-card-spin_17s_linear_-11s_infinite]' },
  { place: 'left-[84%] top-[62%]', spin: 'animate-[scenery-card-spin_26s_linear_-3s_infinite]' },
]

/** Floating, turning duel cards. */
function DuelCards({ motion }: SceneryProps) {
  return (
    <>
      {CARDS.map((card) => (
        <div
          key={card.place}
          data-scenery="duel-card"
          className={cn(
            'absolute h-[64px] w-[44px] rounded-[3px] border border-[rgba(99,230,255,.45)] bg-[rgba(10,17,48,.55)] p-[3px] shadow-[0_0_18px_rgba(99,230,255,.25)]',
            card.place,
            motion && card.spin,
          )}
        >
          <div className="flex h-full w-full items-center justify-center rounded-[2px] border border-[rgba(232,196,104,.5)]">
            <svg viewBox="0 0 20 20" className="w-[22px]" fill="none" stroke="rgba(232,196,104,.8)" strokeWidth="0.9">
              <path d="M10 1.5 L17.4 14.3 H2.6 Z M10 18.5 L2.6 5.7 H17.4 Z" />
              <circle cx="10" cy="10" r="2.4" />
            </svg>
          </div>
        </div>
      ))}
    </>
  )
}

/* ---------------------------------------------------------------- whale */

// The track covers the stage, so its translate in % is a fraction of the stage on both axes.
const WHALE_PATH: Keyframe[] = [
  { transform: 'translate(calc(-2% - 440px), 30%)', opacity: 1 },
  { transform: 'translate(30%, 24%)', opacity: 1, offset: 0.5 },
  { transform: 'translate(110%, 28%)', opacity: 1 },
]
const WHALE_TIMING = { first: 800, minGap: 15000, maxGap: 30000 }
function whaleRun(el: HTMLDivElement): Animation {
  return el.animate(WHALE_PATH, { duration: 42000, easing: 'linear' })
}
const WHALE_DOTS = Array.from({ length: 14 }, (_, i) => ({ cx: 110 + i * 18, cy: 70 + Math.sin(i * 1.3) * 10 }))

/** A translucent space whale crossing now and then: an outline and dots, no constellation lines. */
function Whale({ motion }: SceneryProps) {
  const track = useRef<HTMLDivElement>(null)
  useRecurringRun(track, whaleRun, WHALE_TIMING, motion)
  if (!motion) return null
  return (
    <div ref={track} data-scenery="whale" className="absolute inset-0 opacity-0">
      <svg viewBox="0 0 460 170" className="absolute left-0 top-0 w-[440px]" fill="rgba(99,230,255,.07)" stroke="rgba(99,230,255,.38)" strokeWidth="1.2">
        <path d="M44 90 C90 40 250 30 360 70 C400 84 430 96 442 104 C420 112 380 120 340 122 C250 135 120 132 70 110 C58 104 50 98 44 90 Z" />
        <g className="origin-right [transform-box:fill-box] animate-[scenery-fluke_2.6s_ease-in-out_infinite_alternate]">
          <path d="M50 92 L14 70 Q4 64 2 72 Q12 84 30 94 Q12 104 2 116 Q4 124 14 118 L50 100 Z" />
        </g>
        <path d="M262 118 Q252 150 224 160 Q242 140 238 122 Z" />
        <path d="M372 112 L250 124 M366 117 L260 128 M356 121 L270 131" strokeWidth="0.7" fill="none" />
        <circle cx="404" cy="98" r="2" fill="rgba(200,245,255,.9)" stroke="none" />
        {WHALE_DOTS.map((dot) => (
          <circle key={dot.cx} cx={dot.cx} cy={dot.cy} r="1.1" fill="rgba(200,245,255,.6)" stroke="none" />
        ))}
      </svg>
    </div>
  )
}

/* ---------------------------------------------------------------- warp ships */

const SHIP_TIMING = { first: 2500, minGap: 6000, maxGap: 12000 }
/** One ship out of the tunnel's centre at a random angle, growing as it comes at you. */
function shipRun(el: HTMLDivElement): Animation {
  const angle = Math.random() * Math.PI * 2
  const dx = Math.cos(angle) * 900
  const dy = Math.sin(angle) * 900
  const deg = (angle * 180) / Math.PI
  const at = (f: number, scale: number) => `translate(calc(-50% + ${(dx * f).toFixed(1)}px), calc(-50% + ${(dy * f).toFixed(1)}px)) rotate(${deg.toFixed(1)}deg) scale(${scale})`
  return el.animate(
    [
      { transform: at(0, 0.08), opacity: 0 },
      { transform: at(0.08, 0.4), opacity: 1, offset: 0.35 },
      { transform: at(1, 1.8), opacity: 1 },
    ],
    { duration: 1700, easing: 'cubic-bezier(.6,0,.9,.6)' },
  )
}

/** Small ships shooting out of the warp tunnel (its centre is the stage's middle, 30% down). */
function WarpShip({ motion }: SceneryProps) {
  const ship = useRef<HTMLDivElement>(null)
  useRecurringRun(ship, shipRun, SHIP_TIMING, motion)
  if (!motion) return null
  return (
    <div ref={ship} data-scenery="warp-ship" className="absolute left-1/2 top-[30%] w-[56px] opacity-0">
      <svg viewBox="0 0 56 20">
        <path d="M0 10 L18 8.6 L18 11.4 Z" fill="rgba(143,240,255,.7)" />
        <path d="M18 6 L44 8 L54 10 L44 12 L18 14 L22 10 Z" fill="#CFE9FF" stroke="#63E6FF" strokeWidth="0.6" />
        <path d="M30 7.4 L26 1 L34 7.6 Z M30 12.6 L26 19 L34 12.4 Z" fill="#8FA3C7" />
      </svg>
    </div>
  )
}

/* ---------------------------------------------------------------- asteroids */

const ROCKS = [
  { place: 'left-[5%] top-[20%] w-[46px]', tumble: 'animate-[scenery-tumble_52s_linear_infinite]', points: '6,18 14,6 30,3 42,12 44,28 32,40 14,38 4,30' },
  { place: 'right-[5%] top-[60%] w-[34px]', tumble: 'animate-[scenery-tumble_41s_linear_infinite]', points: '4,14 16,4 34,8 40,22 30,36 12,34 2,24' },
  { place: 'right-[22%] top-[14%] w-[22px]', tumble: 'animate-[scenery-tumble_33s_linear_infinite]', points: '4,10 12,2 26,6 28,20 16,28 4,22' },
]

/** Tumbling asteroids. */
function Asteroids({ motion }: SceneryProps) {
  return (
    <>
      {ROCKS.map((rock) => (
        <svg key={rock.place} data-scenery="asteroid" viewBox="0 0 46 44" className={cn('absolute', rock.place, motion && rock.tumble)}>
          <polygon points={rock.points} fill="#26314D" stroke="#4A5F8A" strokeWidth="1" />
          <circle cx="18" cy="16" r="3.2" fill="#1A2238" />
          <circle cx="28" cy="26" r="2.2" fill="#1A2238" />
          <path d="M10 22 Q16 26 22 24" stroke="rgba(143,163,199,.5)" fill="none" />
        </svg>
      ))}
    </>
  )
}

/** The scenery that moves with the parallax, between the warp canvas and the HUD. */
export function DuelistScenery({ motion }: SceneryProps) {
  return (
    <>
      <Planet motion={motion} />
      <BlackHole motion={motion} />
      <Station motion={motion} />
      <Whale motion={motion} />
      <DuelCards motion={motion} />
      <WarpShip motion={motion} />
      <Asteroids motion={motion} />
    </>
  )
}

/* ---------------------------------------------------------------- request log */

const REQUEST_LOG = [
  'GET /v1/orders 200 · 84ms',
  'POST /v1/cart 201 · 132ms',
  'GET /v1/users/42 200 · 39ms',
  'PATCH /v1/stock 204 · 61ms',
  'GET /health 200 · 8ms',
  'POST /v1/invoices 409 · 77ms',
  'DELETE /v1/sessions 204 · 22ms',
  'GET /v1/products?page=3 200 · 118ms',
]
const LOG_LINES = 5
const LOG_TICK_MS = 1500
// Older lines fade out toward the top.
const LINE_FADE = ['opacity-25', 'opacity-40', 'opacity-50', 'opacity-65', 'opacity-75']

/** Whether a log line's status is a failure (4xx or 5xx), shown in red. */
function isFailedLine(line: string): boolean {
  return / [45]\d\d /.test(line)
}

/**
 * A request log scrolling in the HUD's bottom-right corner; failed requests in red. Still under
 * reduced motion. Hidden below the md breakpoint, where it would scroll behind the translucent card.
 */
export function DuelistRequestLog({ motion }: SceneryProps) {
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!motion) return
    const id = window.setInterval(() => {
      if (!document.hidden) setTick((t) => t + 1)
    }, LOG_TICK_MS)
    return () => window.clearInterval(id)
  }, [motion])

  const lines = Array.from({ length: LOG_LINES }, (_, i) => REQUEST_LOG[(tick + i) % REQUEST_LOG.length])
  return (
    <div data-scenery="request-log" className="absolute bottom-[54px] right-[28px] z-[5] hidden space-y-0.5 text-right font-login-hud text-[10px] leading-[13px] tracking-[0.04em] md:block">
      <p className="text-[var(--d-gold)] opacity-70">LINK 12ms</p>
      {lines.map((line, i) => (
        <p key={`${tick}-${i}`} className={cn(isFailedLine(line) ? 'text-[#FF8A8A]' : 'text-[var(--d-cyan)]', LINE_FADE[i])}>
          {line}
        </p>
      ))}
    </div>
  )
}
