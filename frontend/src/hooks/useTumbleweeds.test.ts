import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useTumbleweeds } from './useTumbleweeds'

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
}

describe('useTumbleweeds', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'Audio',
      class {
        currentTime = 0
        play = () => Promise.resolve()
        pause() {}
        addEventListener() {}
      },
    )
  })

  afterEach(() => {
    cleanup() // unmount every desert, so none is left listening for the next test
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    setHidden(false)
  })

  it('sends a stray within 10 to 20 seconds, and keeps sending them', () => {
    // The gap is random between 10 and 20 seconds; pinned at the middle, it is 15.
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { result } = renderHook(() => useTumbleweeds(true))
    act(() => vi.advanceTimersByTime(14_999))
    expect(result.current.weeds).toHaveLength(0)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current.weeds).toHaveLength(1)
    act(() => vi.advanceTimersByTime(15_000))
    expect(result.current.weeds).toHaveLength(2)
  })

  it('sends no stray while the tab is hidden', () => {
    const { result } = renderHook(() => useTumbleweeds(true))
    setHidden(true)
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current.weeds).toHaveLength(0)
  })

  it('with reduced motion sends no strays, but the console call still adds one', () => {
    const { result } = renderHook(() => useTumbleweeds(false))
    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current.weeds).toHaveLength(0)
    act(() => window.postboyTumbleweed?.())
    expect(result.current.weeds).toHaveLength(1)
  })

  it('drops a tumbleweed once it has rolled off', () => {
    const { result } = renderHook(() => useTumbleweeds(false))
    act(() => {
      window.postboyTumbleweed?.()
      window.postboyTumbleweed?.()
    })
    const [first, second] = result.current.weeds
    act(() => result.current.remove(first.id))
    expect(result.current.weeds).toEqual([second])
  })

  it('stops listening and sending on unmount', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const { unmount } = renderHook(() => useTumbleweeds(true))
    unmount()
    window.postboyTumbleweed?.()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('tumbleweeds live in the desert'))
    expect(vi.getTimerCount()).toBe(0)
    info.mockRestore()
  })
})
