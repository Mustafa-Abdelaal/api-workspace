import type { KeyboardEvent } from 'react'

/**
 * Arrow-key navigation for a `role="tablist"` strip (WAI-ARIA tabs pattern, manual activation):
 * Left/Right move focus to the previous/next tab, Home/End to the first/last; Enter or Space
 * (native on a button) opens the focused one. Activation is manual on purpose: some strips
 * (Body: Form / Urlencoded / Raw) change the request when a tab opens, so passing over a tab
 * must not open it. Put it on the tablist element as `onKeyDown={handleTablistKeyDown}`. Only
 * acts while a tab itself holds focus, so inputs inside the strip keep their own arrow keys.
 */
export function handleTablistKeyDown(e: KeyboardEvent<HTMLElement>): void {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return

  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])'))
  const current = tabs.findIndex((tab) => tab === document.activeElement)
  if (current === -1) return

  const next =
    e.key === 'ArrowRight'
      ? (current + 1) % tabs.length
      : e.key === 'ArrowLeft'
        ? (current - 1 + tabs.length) % tabs.length
        : e.key === 'Home'
          ? 0
          : tabs.length - 1

  e.preventDefault()
  if (next === current) return
  tabs[next].focus()
}
