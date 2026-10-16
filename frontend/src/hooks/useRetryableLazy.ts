import { lazy, useCallback, useState, type ComponentType, type LazyExoticComponent } from 'react'

/**
 * A lazy component's import failed (offline, or the file was removed by a newer deploy).
 * `LazyLoadBoundary` handles only this; any other render error passes through to the
 * boundaries above it.
 */
export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Failed to load part of the app', { cause })
    this.name = 'ChunkLoadError'
  }
}

/**
 * `React.lazy` for a panel that must be able to recover from a failed load.
 *
 * `lazy()` caches a rejected import for the life of the page, so a boundary that only resets
 * would hit the same rejection again. `retry()` swaps in a fresh `lazy()` that calls `load`
 * again — pair it with `LazyLoadBoundary`'s Try again.
 */
export function useRetryableLazy<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
): [LazyExoticComponent<ComponentType<P>>, () => void] {
  const [Lazy, setLazy] = useState(() => lazyWithLoadError(load))
  const retry = useCallback(() => setLazy(() => lazyWithLoadError(load)), [load])
  return [Lazy, retry]
}

function lazyWithLoadError<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() =>
    load().catch((error: unknown) => {
      throw new ChunkLoadError(error)
    }),
  )
}
