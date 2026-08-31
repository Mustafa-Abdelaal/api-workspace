/**
 * Pure day/night arc math for the Wanderer login backdrop (ADR-023 §3.2). Kept dependency-free
 * so it's unit-testable without mounting canvas/DOM — the sky-gradient keyframes and disc
 * arc-math values below are copied verbatim from the live reference artifact
 * (https://claude.ai/code/artifact/0e32752d-0ee3-4616-91e7-49f08933154f).
 */

interface SkyStop {
  hour: number
  top: string
  bottom: string
}

// "Celestial, untethered" — full hue travel across the 24h cycle (ADR-023 §3.2).
export const SKY_STOPS: SkyStop[] = [
  { hour: 0, top: '#141C42', bottom: '#080B1E' },
  { hour: 5, top: '#3A3B66', bottom: '#7A5A78' },
  { hour: 6.5, top: '#D9C4EC', bottom: '#F3A6B4' },
  { hour: 12, top: '#BFE2FF', bottom: '#F4F8FF' },
  { hour: 17.5, top: '#E77A5A', bottom: '#7A3A78' },
  { hour: 19, top: '#2A2A55', bottom: '#0E1230' },
  { hour: 24, top: '#141C42', bottom: '#080B1E' },
]

const SUNRISE = 6
const SUNSET = 18

// Arc clamp constants — prevents the disc from sinking below the dune silhouette or
// off-stage (ADR-023 §3.2, fixed a real "disc disappearing" bug in the reference artifact).
// The reference artifact tuned these as absolute pixels (Y_MIN=34, Y_MAX=480) measured from
// its `.brand-block` anchor, which itself sits 46px down from the stage top — so true
// on-stage pixel offsets are 46+34=80 and 46+480=526 against its fixed 780px-tall demo stage.
// The production login page is a full-bleed viewport-height stage instead (ADR-023 §3.1), so
// those are expressed as percentages of stage height here to stay proportional at any
// viewport size.
const STAGE_TOP_OFFSET = 46
const Y_MIN_PERCENT = ((STAGE_TOP_OFFSET + 34) / 780) * 100
const Y_MAX_PERCENT = ((STAGE_TOP_OFFSET + 480) / 780) * 100
const X_MIN = 8
const X_MAX = 92

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t)
}

function mixHexColors(c1: string, c2: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(c1)
  const [r2, g2, b2] = hexToRgb(c2)
  return `rgb(${lerp(r1, r2, t)}, ${lerp(g1, g2, t)}, ${lerp(b1, b2, t)})`
}

export interface SkyColors {
  top: string
  bottom: string
}

/** Interpolates the sky gradient's top/bottom colors for a given hour (0–24). */
export function skyColorsAtHour(hour: number): SkyColors {
  for (let i = 0; i < SKY_STOPS.length - 1; i++) {
    const a = SKY_STOPS[i]
    const b = SKY_STOPS[i + 1]
    if (hour >= a.hour && hour <= b.hour) {
      const t = (hour - a.hour) / (b.hour - a.hour)
      return { top: mixHexColors(a.top, b.top, t), bottom: mixHexColors(a.bottom, b.bottom, t) }
    }
  }
  return { top: SKY_STOPS[0].top, bottom: SKY_STOPS[0].bottom }
}

export interface DiscPosition {
  /** Percentage from the left edge of the stage (0–100). */
  xPercent: number
  /** Percentage from the top of the stage (0–100). */
  yPercent: number
  /** Sun during the day, moon at night. */
  isSun: boolean
}

/** Computes the Wanderer disc's arc position/phase for a given hour (0–24). */
export function discPositionAtHour(hour: number): DiscPosition {
  const isSun = hour >= SUNRISE && hour <= SUNSET
  const t = isSun
    ? (hour - SUNRISE) / (SUNSET - SUNRISE)
    : (hour < SUNRISE ? hour + 24 - SUNSET : hour - SUNSET) / (24 - (SUNSET - SUNRISE))
  const angle = t * Math.PI
  return {
    xPercent: X_MIN + (X_MAX - X_MIN) * t,
    yPercent: Y_MAX_PERCENT - (Y_MAX_PERCENT - Y_MIN_PERCENT) * Math.sin(angle),
    isSun,
  }
}

/** Formats an hour-of-day float (e.g. 13.5) as a zero-padded "HH:MM" clock stamp. */
export function formatHourStamp(hour: number): string {
  let hh = Math.floor(hour)
  let mm = Math.round((hour - hh) * 60)
  if (mm === 60) {
    mm = 0
    hh = (hh + 1) % 24
  }
  return `${hh < 10 ? '0' : ''}${hh}:${mm < 10 ? '0' : ''}${mm}`
}

/** The real local hour-of-day as a float, e.g. 13.5 for 1:30pm. */
export function currentLocalHour(): number {
  const now = new Date()
  return now.getHours() + now.getMinutes() / 60
}
