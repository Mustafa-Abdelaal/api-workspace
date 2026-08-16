import { describe, it, expect } from 'vitest'
import { createRef } from 'react'
import { renderHook } from '@testing-library/react'
import { useMergedRef } from './useMergedRef'

describe('useMergedRef', () => {
  it('sets the node on every ref object passed', () => {
    const a = createRef<HTMLDivElement>()
    const b = createRef<HTMLDivElement>()
    const node = document.createElement('div')

    const { result } = renderHook(() => useMergedRef(a, b))
    result.current(node)

    expect(a.current).toBe(node)
    expect(b.current).toBe(node)
  })

  it('calls a callback ref passed, with the same node', () => {
    const calls: (HTMLDivElement | null)[] = []
    const node = document.createElement('div')

    const { result } = renderHook(() => useMergedRef<HTMLDivElement>((n) => { calls.push(n) }, undefined))
    result.current(node)

    expect(calls).toEqual([node])
  })

  it('ignores undefined refs without throwing', () => {
    const a = createRef<HTMLDivElement>()
    const node = document.createElement('div')

    const { result } = renderHook(() => useMergedRef(a, undefined))

    expect(() => result.current(node)).not.toThrow()
    expect(a.current).toBe(node)
  })
})
