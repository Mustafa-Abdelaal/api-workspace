import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useOpenedOnce } from './useOpenedOnce'

describe('useOpenedOnce', () => {
  it('stays false while never opened', () => {
    const { result, rerender } = renderHook(({ open }) => useOpenedOnce(open), { initialProps: { open: false } })
    rerender({ open: false })
    expect(result.current).toBe(false)
  })

  it('turns true on the first open and stays true after closing', () => {
    const { result, rerender } = renderHook(({ open }) => useOpenedOnce(open), { initialProps: { open: false } })
    rerender({ open: true })
    expect(result.current).toBe(true)
    rerender({ open: false })
    expect(result.current).toBe(true)
  })

  it('is true on the first render when it starts open', () => {
    const { result } = renderHook(() => useOpenedOnce(true))
    expect(result.current).toBe(true)
  })
})
