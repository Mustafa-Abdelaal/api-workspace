/**
 * The login disc's theme switch (ADR-023 §3.2): a circle in the new world's sky grows out of the
 * disc by `transform: scale`, the theme is swapped under it, and it fades away. Only transform and
 * opacity move, so the page is not snapshotted or repainted on every frame (DESIGN.md "Motion
 * budget"). Plain DOM and the Web Animations API, like `loginLight.ts`: the geometry is only known
 * at click time.
 */

import { farthestCorner } from '@/lib/loginLight'
import type { SkyColors } from '@/lib/wandererClock'

export const THEME_CIRCLE_GROW_MS = 500
export const THEME_CIRCLE_FADE_MS = 200

const SKY_CLASS = {
  dark: '[background:radial-gradient(circle,#0A1130_0%,#04060D_70%)]',
  // Painted from `sky` below.
  light: '',
} as const

export interface ThemeCircleOptions {
  /** The disc's on-screen box: the circle grows from its centre. */
  disc: DOMRect
  /** The theme being switched to. */
  to: keyof typeof SKY_CLASS
  /** The desert sky the light theme will show: it follows the clock, so it is passed in. */
  sky: SkyColors
  /** Swaps the theme; called once, while the circle covers the screen. */
  swap: () => void
}

let running = false

/**
 * Plays the circle and calls `swap` under it. A click while it plays (grow and fade) is ignored,
 * so two circles never overlap and the theme cannot flip back. Without the Web Animations API the theme swaps at once.
 */
export function playThemeCircle({ disc, to, sky, swap }: ThemeCircleOptions): void {
  if (running) return
  if (typeof document.body.animate !== 'function') {
    swap()
    return
  }
  running = true
  const x = disc.left + disc.width / 2
  const y = disc.top + disc.height / 2
  const radius = farthestCorner(x, y)
  const circle = document.createElement('div')
  circle.className = `pointer-events-none fixed z-[99] rounded-full ${SKY_CLASS[to]}`
  circle.setAttribute('aria-hidden', 'true')
  circle.dataset.testid = 'theme-circle'
  Object.assign(circle.style, {
    left: `${x - radius}px`,
    top: `${y - radius}px`,
    width: `${radius * 2}px`,
    height: `${radius * 2}px`,
  })
  if (to === 'light') {
    // A style assignment, not a class: the colours are computed from the clock at click time.
    // The stops are in screen pixels, so the fully grown circle lines up with the real sky.
    const screenTop = radius - y
    circle.style.backgroundImage = `linear-gradient(to bottom, ${sky.top} ${screenTop}px, ${sky.bottom} ${screenTop + window.innerHeight}px)`
  }
  document.body.append(circle)

  const settled = (animation: Animation) => animation.finished.then(() => undefined, () => undefined)
  void settled(
    circle.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], {
      duration: THEME_CIRCLE_GROW_MS,
      easing: 'cubic-bezier(.65,0,.35,1)',
      fill: 'forwards',
    }),
  )
    .then(() => {
      swap()
      return settled(circle.animate([{ opacity: 1 }, { opacity: 0 }], { duration: THEME_CIRCLE_FADE_MS, fill: 'forwards' }))
    })
    .finally(() => {
      running = false
      circle.remove()
    })
}
