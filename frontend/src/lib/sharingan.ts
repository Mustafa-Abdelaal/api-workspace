/**
 * The Rinne Sharingan on the Duelist login stage, LOGIN-STAGE-MOTION slice f (ADR-023 §3.10).
 *
 * Module state (on or off, and how many red stars the visitor has clicked) with subscribers, the
 * way `postboyClock` and `tumbleweeds` keep theirs. Installs `window.postboyEye()` (toggle) and
 * `window.postboyEye.clear()` (off) in every build: no visible control, reachable from the
 * console. The stage (the Duelist sign-in screen) registers itself with `setEyeStage(true)`
 * while it shows; with no stage up (Wanderer, or any page but sign-in) every call returns
 * quietly, and the eye is off whenever the stage goes away.
 */

export interface EyeState {
  on: boolean
  /** Red stars clicked so far (0 to 2); the third wakes the eye and the count starts over. */
  stars: number
}

export const RED_STARS_TO_WAKE = 3

let state: EyeState = { on: false, stars: 0 }
let stageUp = false
const listeners = new Set<() => void>()

function publish(next: EyeState): void {
  if (next.on === state.on && next.stars === state.stars) return
  state = next
  for (const listener of listeners) listener()
}

export function getEyeState(): EyeState {
  return state
}

/** Subscribes to eye changes; returns an unsubscribe function. */
export function subscribeEye(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The Duelist sign-in stage registers while it shows; its going away turns the eye off. */
export function setEyeStage(available: boolean): void {
  stageUp = available
  if (!available) publish({ on: false, stars: 0 })
}

/** Turns the eye on or off. Returns false (and does nothing) when no stage is showing. */
export function setEye(on: boolean): boolean {
  if (!stageUp) return false
  publish({ on, stars: 0 })
  return true
}

export function toggleEye(): boolean {
  return setEye(!state.on)
}

export function clearEye(): boolean {
  return setEye(false)
}

/** A red star was clicked: with the eye on it turns it off, otherwise it adds a circling tomoe, and the third wakes the eye. */
export function clickRedStar(): boolean {
  if (!stageUp) return false
  if (state.on) return setEye(false)
  const stars = state.stars + 1
  if (stars >= RED_STARS_TO_WAKE) return setEye(true)
  publish({ on: false, stars })
  return true
}

/* ---------------------------------------------------------------- the eye's geometry */

/** One comma-shaped tomoe: a head at the origin (radius 1) and a tail curling clockwise from its outer side. */
export const TOMOE_PATH = 'M -0.95 -0.3 C -0.4 -1.9 1.6 -1.7 2 0.2 C 1.3 -0.7 0.3 -0.9 0.2 -0.9 Z'

export interface EyeRing {
  /** Radius in the 200-unit eye. */
  r: number
  /** Scale of each tomoe. */
  size: number
  /** Degrees the ring's tomoe are turned: the middle ring sits 60° off the other two. */
  turn: number
}

export const EYE_RINGS: readonly EyeRing[] = [
  { r: 78, size: 6, turn: 0 },
  { r: 57, size: 5.5, turn: 60 },
  { r: 36, size: 4.5, turn: 0 },
]

/** Where each ring's three tomoe sit and how far to turn them so the tail follows the ring clockwise. */
export function ringTomoe(ring: EyeRing): { x: number; y: number; rotate: number }[] {
  return [0, 120, 240].map((step) => {
    const angle = ring.turn + step - 90
    const rad = (angle * Math.PI) / 180
    return { x: +(ring.r * Math.cos(rad)).toFixed(2), y: +(ring.r * Math.sin(rad)).toFixed(2), rotate: angle + 90 }
  })
}

/* ---------------------------------------------------------------- the console hook */

declare global {
  interface Window {
    postboyEye?: { (): void; clear: () => void }
  }
}

const NO_STAGE = 'postboyEye: the eye lives on the Duelist sign-in screen. Open it in the dark theme to see it.'

function installGlobalHook(): void {
  if (typeof window === 'undefined') return
  const hook = () => {
    if (!toggleEye()) console.info(NO_STAGE)
  }
  hook.clear = () => {
    if (!clearEye()) console.info(NO_STAGE)
  }
  window.postboyEye = hook
}

installGlobalHook()
