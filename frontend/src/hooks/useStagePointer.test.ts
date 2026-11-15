import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useStagePointer } from './useStagePointer'

function move(x: number, y: number) {
  window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }))
}

describe('useStagePointer', () => {
  it('follows the pointer and forgets it when the pointer leaves the page', () => {
    const { result } = renderHook(() => useStagePointer(true))
    expect(result.current.current).toBeNull()
    move(120, 340)
    expect(result.current.current).toEqual({ x: 120, y: 340 })
    document.documentElement.dispatchEvent(new Event('pointerleave'))
    expect(result.current.current).toBeNull()
  })

  it('listens to nothing when disabled (reduced motion)', () => {
    const { result } = renderHook(() => useStagePointer(false))
    move(10, 10)
    expect(result.current.current).toBeNull()
  })

  it('removes both listeners on unmount', () => {
    const windowOff = vi.spyOn(window, 'removeEventListener')
    const rootOff = vi.spyOn(document.documentElement, 'removeEventListener')
    const { unmount } = renderHook(() => useStagePointer(true))
    unmount()
    expect(windowOff).toHaveBeenCalledWith('pointermove', expect.any(Function))
    expect(rootOff).toHaveBeenCalledWith('pointerleave', expect.any(Function))
    windowOff.mockRestore()
    rootOff.mockRestore()
  })
})
