/** Frames to keep trying for: a just-added step's picker is disabled until the project's endpoint
 *  list answers, and a disabled input can't take focus (the list is one request away). */
const MAX_REVEAL_FRAMES = 60

/** Brings a just-added Workflow step into view and puts the cursor in its endpoint search,
 *  once the step has rendered and the picker is ready to take focus. Scrolls once; a retry only
 *  runs while the user hasn't moved the cursor somewhere else themselves. */
export function revealStep(stepKey: string): void {
  const selector = `[data-testid="endpoint-picker-input-${stepKey}"]`
  // What had focus when the reveal was asked for — the Add step button the browser focused on
  // click, or nothing; focus the user moves anywhere else is theirs to keep.
  const opener = document.activeElement
  let scrolled = false
  let remainingFrames = MAX_REVEAL_FRAMES

  function reveal() {
    const el = document.querySelector<HTMLInputElement>(selector)
    if (!el) return
    if (!scrolled) {
      el.scrollIntoView?.({ block: 'nearest' })
      scrolled = true
    } else {
      const active = document.activeElement
      if (active !== document.body && active !== opener) return
    }
    el.focus()
    if (document.activeElement !== el && remainingFrames-- > 0) requestAnimationFrame(reveal)
  }

  requestAnimationFrame(reveal)
}
