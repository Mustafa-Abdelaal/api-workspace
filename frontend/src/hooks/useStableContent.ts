import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/** Whether two values hold the same data — plain JSON-shaped values only (lists and objects of
 * strings, numbers and booleans). */
function sameContent(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/** Returns the previous reference while `value` holds the same data, so a `memo`ed child that
 * receives it isn't re-rendered by a list or object that was rebuilt with identical contents. */
export function useStableContent<T>(value: T): T {
  // The cache only ever swaps in data equal to what it held, so a repeated render is harmless.
  const [cache] = useState(() => ({ value }))
  // eslint-disable-next-line react-hooks/immutability -- identity-preserving memo cache, only swapped for changed data
  if (!sameContent(cache.value, value)) cache.value = value
  return cache.value
}

/** `useStableContent` for each entry of a record on its own: an entry whose data didn't change
 * keeps its reference while the others are replaced. */
export function useStableContentByKey<T>(values: Record<string, T>): Record<string, T> {
  const [cache] = useState(() => ({ entries: {} as Record<string, T> }))
  const next: Record<string, T> = {}
  for (const [key, value] of Object.entries(values)) {
    const previous = cache.entries[key]
    next[key] = previous !== undefined && sameContent(previous, value) ? previous : value
  }
  // eslint-disable-next-line react-hooks/immutability -- remembers the references handed out this render
  cache.entries = next
  return next
}

/** A function that never changes identity but always runs the latest `callback`, so handlers that
 * read the current render's state can be handed to `memo`ed children. */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const ref = useRef(callback)
  useLayoutEffect(() => {
    ref.current = callback
  })
  return useCallback((...args: Args) => ref.current(...args), [])
}
