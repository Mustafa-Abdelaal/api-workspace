import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

function mockMatchMedia(initialMatches: boolean) {
  const listeners = new Set<(e: { matches: boolean }) => void>()
  let matches = initialMatches
  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (_event: string, cb: (e: { matches: boolean }) => void) => listeners.add(cb),
    removeEventListener: (_event: string, cb: (e: { matches: boolean }) => void) => listeners.delete(cb),
  }
  window.matchMedia = vi.fn().mockReturnValue(mql)
  return {
    fireChange(next: boolean) {
      matches = next
      listeners.forEach((cb) => cb({ matches: next }))
    },
  }
}

describe('usePrefersReducedMotion', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns false when the media query does not match', () => {
    mockMatchMedia(false)
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
  })

  it('returns true when the media query matches on mount', () => {
    mockMatchMedia(true)
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(true)
  })

  it('updates reactively when the OS preference changes', () => {
    const { fireChange } = mockMatchMedia(false)
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
    act(() => fireChange(true))
    expect(result.current).toBe(true)
  })

  it('defaults to false when matchMedia is unavailable (e.g. jsdom without it)', () => {
    // @ts-expect-error -- simulating an environment without matchMedia
    delete window.matchMedia
    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(false)
  })
})
