import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useWandererHour } from './useWandererHour'
import { clearClockOverride, setClockOverride } from '@/lib/postboyClock'

describe('useWandererHour', () => {
  afterEach(() => {
    clearClockOverride()
    vi.useRealTimers()
  })

  it('returns the real local hour when no debug override is set', () => {
    const { result } = renderHook(() => useWandererHour())
    expect(result.current).toBeGreaterThanOrEqual(0)
    expect(result.current).toBeLessThan(24)
  })

  it('reflects the debug clock override immediately once set', () => {
    setClockOverride(3)
    const { result } = renderHook(() => useWandererHour())
    expect(result.current).toBe(3)
  })

  it('updates reactively when the override changes after mount', () => {
    const { result } = renderHook(() => useWandererHour())
    act(() => setClockOverride(21))
    expect(result.current).toBe(21)
  })

  it('resumes the real clock after clear()', () => {
    setClockOverride(9)
    const { result } = renderHook(() => useWandererHour())
    expect(result.current).toBe(9)
    act(() => clearClockOverride())
    expect(result.current).toBeGreaterThanOrEqual(0)
    expect(result.current).toBeLessThan(24)
  })
})
