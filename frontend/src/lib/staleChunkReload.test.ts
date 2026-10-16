import { describe, it, expect, vi, afterEach } from 'vitest'
import { installStaleChunkReload } from './staleChunkReload'

function makeWindow(storage: Pick<Storage, 'getItem' | 'setItem'>, { onLine = true } = {}) {
  const target = new EventTarget()
  const reload = vi.fn()
  const win = Object.assign(target, {
    sessionStorage: storage,
    location: { reload },
    navigator: { onLine },
  }) as unknown as Window
  return { win, reload }
}

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
}

function firePreloadError(win: Window) {
  const event = new Event('vite:preloadError', { cancelable: true })
  win.dispatchEvent(event)
  return event
}

describe('installStaleChunkReload', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reloads when a lazy chunk fails to load, without swallowing the error', () => {
    const { win, reload } = makeWindow(memoryStorage())
    installStaleChunkReload(win)

    const event = firePreloadError(win)

    expect(reload).toHaveBeenCalledTimes(1)
    // Not prevented: Vite rethrows the real load error, so if the user stays on the page
    // (unsaved-edits prompt) the panel's boundary shows it instead of a masked TypeError.
    expect(event.defaultPrevented).toBe(false)
  })

  it('does not reload again within 10 seconds', () => {
    vi.useFakeTimers()
    const { win, reload } = makeWindow(memoryStorage())
    installStaleChunkReload(win)

    firePreloadError(win)
    vi.advanceTimersByTime(5_000)
    firePreloadError(win)
    expect(reload).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(6_000)
    firePreloadError(win)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload while the browser is offline', () => {
    const { win, reload } = makeWindow(memoryStorage(), { onLine: false })
    installStaleChunkReload(win)

    firePreloadError(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('does not reload when session storage is unavailable, so it cannot loop', () => {
    const { win, reload } = makeWindow({
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    })
    installStaleChunkReload(win)

    firePreloadError(win)

    expect(reload).not.toHaveBeenCalled()
  })

  it('stops listening once uninstalled', () => {
    const { win, reload } = makeWindow(memoryStorage())
    const uninstall = installStaleChunkReload(win)
    uninstall()

    firePreloadError(win)

    expect(reload).not.toHaveBeenCalled()
  })
})
