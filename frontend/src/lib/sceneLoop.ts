/**
 * The login stage's one animation loop per scene (ADR-023 §3.8): each backdrop draws its canvas
 * and moves its parallax layers from a single `requestAnimationFrame` loop, paused while the
 * tab is hidden so a sign-in page left open in the background costs nothing.
 */

/** Runs `frame` once per animation frame while the tab is visible. Returns a stop function. */
export function startSceneLoop(frame: () => void): () => void {
  let frameId: number | undefined
  let stopped = false

  function tick() {
    frameId = undefined
    if (stopped || document.hidden) return
    frame()
    frameId = requestAnimationFrame(tick)
  }

  function onVisibilityChange() {
    if (!document.hidden && frameId === undefined) tick()
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
  tick()

  return () => {
    stopped = true
    if (frameId !== undefined) cancelAnimationFrame(frameId)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}

/** The pointer's position in viewport px, or null when it is off the page. */
export type StagePointer = { x: number; y: number } | null

export interface ParallaxLayer {
  el: HTMLElement | null
  /** How far the layer travels across the whole screen width, in px: nearer layers move more. */
  depth: number
}

/**
 * Parallax that eases toward the pointer. Call the returned function once per frame: layers
 * shift sideways against the pointer by their depth, and down (never up, so the dunes anchored
 * to the bottom never lift off it) by a third of it.
 */
export function createParallax(): (layers: readonly ParallaxLayer[], pointer: StagePointer) => void {
  let x = 0
  let y = 0
  let applied = ''
  return (layers, pointer) => {
    const targetX = pointer ? pointer.x / window.innerWidth - 0.5 : 0
    const targetY = pointer ? pointer.y / window.innerHeight : 0.5
    x += (targetX - x) * 0.06
    y += (targetY - y) * 0.06
    const key = `${x.toFixed(3)},${y.toFixed(3)}`
    if (key === applied) return
    applied = key
    for (const { el, depth } of layers) {
      if (el) el.style.transform = `translate3d(${(-x * depth).toFixed(2)}px, ${(y * depth * 0.3).toFixed(2)}px, 0)`
    }
  }
}

/** Puts the layers back where they started (the loop stopped, e.g. reduced motion was switched on). */
export function resetParallax(layers: readonly ParallaxLayer[]): void {
  for (const { el } of layers) if (el) el.style.transform = ''
}
