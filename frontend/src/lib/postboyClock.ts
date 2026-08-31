/**
 * Debug clock override for the Wanderer login backdrop (ADR-023 §3.2, resolved mechanism
 * replacing the reference artifact's dev-only scrub slider — that slider does not ship).
 *
 * Installs `window.postboyClock = { set(hour), clear() }` in every build, including
 * production — deliberately not gated behind a dev flag or env check. There is no visible UI
 * affordance; it's reachable only by a user who opens devtools and calls it from the console.
 * `set(hour)` pins the disc/sky to that hour in-memory until `clear()` is called or the page
 * reloads — no persistence, real time resumes automatically on reload.
 */

let override: number | null = null
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

/** Returns the currently pinned hour override, or null if real time is in effect. */
export function getClockOverride(): number | null {
  return override
}

/** Subscribes to override changes; returns an unsubscribe function. */
export function subscribeClockOverride(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setClockOverride(hour: number): void {
  override = hour
  notify()
}

export function clearClockOverride(): void {
  override = null
  notify()
}

declare global {
  interface Window {
    postboyClock?: { set: (hour: number) => void; clear: () => void }
  }
}

function installGlobalHook(): void {
  if (typeof window === 'undefined') return
  window.postboyClock = {
    set: setClockOverride,
    clear: clearClockOverride,
  }
}

installGlobalHook()
