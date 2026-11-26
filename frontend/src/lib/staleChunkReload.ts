const LAST_RELOAD_KEY = 'postboy:stale-chunk-reload-at'
const RELOAD_WINDOW_MS = 10_000

/**
 * Lazily loaded panels and dialogs (Project Settings, Workflow tabs, Variables, Import) are
 * separate hashed files. After a new deploy the previous build's files are gone, so a page
 * still running the old build fails to load them. Vite reports that as `vite:preloadError`;
 * reloading fetches the current build instead (Vite's documented recovery). The workspace's
 * `beforeunload` guard still asks first when a Workflow tab has unsaved edits.
 *
 * The event is never `preventDefault()`ed, so the real load error still reaches the panel's
 * `LazyLoadBoundary` — that is what the user sees if they choose to stay on the page, and it
 * offers Try again. No reload while offline (a dropped connection is not a new deploy), none
 * without session storage, and at most one per 10 seconds, so a genuinely broken file cannot
 * reload in a loop.
 */
export function installStaleChunkReload(win: Window = window): () => void {
  function onPreloadError() {
    if (!win.navigator.onLine) return
    try {
      const lastReloadAt = Number(win.sessionStorage.getItem(LAST_RELOAD_KEY)) || 0
      if (Date.now() - lastReloadAt < RELOAD_WINDOW_MS) return
      win.sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()))
    } catch {
      return
    }
    win.location.reload()
  }
  win.addEventListener('vite:preloadError', onPreloadError)
  return () => win.removeEventListener('vite:preloadError', onPreloadError)
}
