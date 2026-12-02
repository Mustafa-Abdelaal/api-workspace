/**
 * The sign-in success light (LOGIN-STAGE-MOTION slice b, ADR-023 §3.7). The disc is one eyelid:
 * its face rolls up from the bottom like a garage door, uncovering the light inside, which then
 * swells from the disc over the whole screen. The route changes underneath while the screen is
 * covered, and `fadeLoginLight()` fades it onto the workspace.
 *
 * Plain DOM appended to `document.body`, not React: the light has to outlive the login page,
 * which unmounts the moment the session is set. Geometry comes from the disc's live position
 * (Wanderer's disc moves along the sun/moon arc), so it is computed here and animated with the
 * Web Animations API. Without that API (old browsers, jsdom) nothing animates and the promise
 * resolves at once, so sign-in never waits on the light.
 */

const LID_MS = 550
const SWELL_MS = 500
const FADE_MS = 450
/** The dive through the Sharingan's pupil: the eye's own zoom (`eye-dive`, 1s) and the black from the pupil. */
export const DIVE_MS = 1000
const REDUCED_COVER_MS = 250
/** If nothing fades the light (the route change failed), it fades itself after this long. */
const SAFETY_FADE_MS = 1500

const LIGHT_CLASS = {
  duelist:
    '[background:radial-gradient(circle_at_50%_18%,#F7FFFF_0%,#D6FAFF_32%,#9BEBFB_68%,#5CC3E6_100%)]',
  wanderer: '[background:radial-gradient(circle_at_50%_18%,#FFFFFF_0%,#FFFBF2_60%,#FFF3DC_100%)]',
} as const

const LENS_CLASS = {
  duelist: '[background:radial-gradient(circle,#FFFFFF_0%,#DFFBFF_45%,#8FF0FF_100%)]',
  wanderer: '[background:radial-gradient(circle,#FFFFFF_0%,#FFFFFF_55%,#FFF6E2_100%)]',
} as const

const LID_EDGE_CLASS = {
  duelist: 'bg-[#63E6FF] shadow-[0_0_6px_rgba(99,230,255,.9)]',
  wanderer: 'bg-[#9A4F12] shadow-[0_0_6px_rgba(255,214,150,.9)]',
} as const

export interface LoginLightOptions {
  /** The disc's on-screen box: the eyelid opens over it and the light swells from its centre. */
  disc: DOMRect
  world: 'duelist' | 'wanderer'
  reducedMotion: boolean
  /** Called as the light starts to swell (Duelist speeds its warp tunnel up here). */
  onSwell?: () => void
  /**
   * The Sharingan is on and the screen dives through its pupil (slice f): instead of the eyelid
   * and the light, black swells from the pupil (`x`, `y`, `radius` in screen px) over the screen.
   * Ignored with reduced motion, which stays the plain fade.
   */
  dive?: { x: number; y: number; radius: number }
}

let current: { root: HTMLDivElement; safetyTimer: number | undefined } | null = null

function canAnimate(): boolean {
  return typeof document !== 'undefined' && typeof document.body.animate === 'function'
}

function play(el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Promise<void> {
  return el.animate(keyframes, { fill: 'forwards', ...options }).finished.then(
    () => undefined,
    () => undefined, // cancelled (element removed): carry on
  )
}

function element(className: string): HTMLDivElement {
  const el = document.createElement('div')
  el.className = className
  return el
}

/** Distance from a point to the screen's farthest corner: how far a circle from it must grow to cover the screen. */
export function farthestCorner(x: number, y: number): number {
  const w = window.innerWidth
  const h = window.innerHeight
  return Math.max(Math.hypot(x, y), Math.hypot(w - x, y), Math.hypot(x, h - y), Math.hypot(w - x, h - y))
}

/**
 * Opens the eyelid and swells the light over the screen; resolves once the screen is covered.
 * With reduced motion the light is a plain fade over the screen.
 */
export async function coverWithLoginLight({ disc, world, reducedMotion, onSwell, dive }: LoginLightOptions): Promise<void> {
  if (!canAnimate()) return
  removeNow()

  // One layer under the anime effects' canvas (`z-[100]`), whichever was added to the page first, so the sign-in effect plays over the light.
  const root = element('pointer-events-none fixed inset-0 z-[99] overflow-hidden')
  root.setAttribute('aria-hidden', 'true')
  root.dataset.testid = 'login-light'
  const solid = element(`absolute inset-0 opacity-0 ${LIGHT_CLASS[world]}`)
  root.append(solid)
  current = { root, safetyTimer: undefined }
  document.body.append(root)

  if (reducedMotion) {
    solid.classList.remove('opacity-0')
    await play(root, [{ opacity: 0 }, { opacity: 1 }], { duration: REDUCED_COVER_MS, easing: 'ease-out' })
    armSafetyFade(root)
    return
  }

  if (dive) {
    // The eye is zooming at the same time: black swells from its pupil and the screen falls through.
    onSwell?.()
    solid.className = 'absolute inset-0 bg-black'
    await play(
      solid,
      [
        { clipPath: `circle(${dive.radius}px at ${dive.x}px ${dive.y}px)` },
        { clipPath: `circle(${farthestCorner(dive.x, dive.y)}px at ${dive.x}px ${dive.y}px)` },
      ],
      { duration: DIVE_MS, easing: 'cubic-bezier(.55,0,.9,.4)' },
    )
    armSafetyFade(root)
    return
  }

  // 1. One lid: the disc's face rolls up from its bottom edge, uncovering the light inside.
  const lens = element('absolute overflow-hidden rounded-full')
  Object.assign(lens.style, {
    left: `${disc.left}px`,
    top: `${disc.top}px`,
    width: `${disc.width}px`,
    height: `${disc.height}px`,
  })
  const inside = element(`absolute inset-0 ${LENS_CLASS[world]}`)
  const edge = element(`absolute inset-x-0 top-0 h-[2px] ${LID_EDGE_CLASS[world]}`)
  lens.append(inside, edge)
  // Under the full-screen light, so the swell covers the open lid without a seam.
  root.insertBefore(lens, solid)

  const lid = { duration: LID_MS, easing: 'ease-in-out' }
  await Promise.all([
    play(inside, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)' }], lid),
    play(edge, [{ transform: `translateY(${disc.height}px)`, opacity: 1 }, { transform: 'translateY(0)', opacity: 0.2 }], lid),
  ])
  if (current?.root !== root) return
  edge.remove()

  // 2. The light swells from the disc over the whole screen.
  onSwell?.()
  const x = disc.left + disc.width / 2
  const y = disc.top + disc.height / 2
  solid.classList.remove('opacity-0')
  await play(
    solid,
    [{ clipPath: `circle(${disc.width / 2}px at ${x}px ${y}px)` }, { clipPath: `circle(${farthestCorner(x, y)}px at ${x}px ${y}px)` }],
    { duration: SWELL_MS, easing: 'cubic-bezier(.55,0,.9,.4)' },
  )
  if (current?.root !== root) return
  lens.remove()
  armSafetyFade(root)
}

function armSafetyFade(root: HTMLDivElement): void {
  if (current?.root !== root) return
  current.safetyTimer = window.setTimeout(fadeLoginLight, SAFETY_FADE_MS)
}

function removeNow(): void {
  if (!current) return
  window.clearTimeout(current.safetyTimer)
  current.root.remove()
  current = null
}

/** Fades the light away onto whatever is now underneath it (the workspace), then removes it. */
export function fadeLoginLight(): void {
  if (!current) return
  const { root, safetyTimer } = current
  window.clearTimeout(safetyTimer)
  current = null
  if (!canAnimate()) {
    root.remove()
    return
  }
  void play(root, [{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out' }).then(() => root.remove())
}
