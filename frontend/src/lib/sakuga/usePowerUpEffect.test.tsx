import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { playEffect } from '@/lib/sakuga'
import { resetUIStore, useUIStore } from '@/lib/store'
import { usePowerUpEffect } from './usePowerUpEffect'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

function mountAt(level: 'off' | 'subtle' | 'bold' | 'crazy' | 'anime') {
  resetUIStore()
  useUIStore.setState({ animeLevel: level })
  const anchor = document.createElement('button')
  const hook = renderHook(() => usePowerUpEffect({ current: anchor }))
  return { anchor, ...hook }
}

describe('usePowerUpEffect', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it.each(['off', 'bold'] as const)('is quiet on mount at %s', (level) => {
    mountAt(level)
    expect(playEffect).not.toHaveBeenCalled()
  })

  it.each(['subtle', 'bold', 'crazy', 'anime'] as const)('asks for fx-power-up at the anchor when the level goes from Off to %s', (level) => {
    const { anchor } = mountAt('off')

    act(() => useUIStore.getState().setAnimeLevel(level))

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(anchor, 'fx-power-up')
  })

  it('asks for fx-power-up when the level changes between non-Off levels', () => {
    const { anchor } = mountAt('bold')

    act(() => useUIStore.getState().setAnimeLevel('crazy'))
    act(() => useUIStore.getState().setAnimeLevel('anime'))

    expect(playEffect).toHaveBeenCalledTimes(2)
    expect(playEffect).toHaveBeenNthCalledWith(1, anchor, 'fx-power-up')
    expect(playEffect).toHaveBeenNthCalledWith(2, anchor, 'fx-power-up')
  })

  it('stays quiet when the level goes to Off or does not change', () => {
    const { anchor } = mountAt('crazy')

    act(() => useUIStore.getState().setAnimeLevel('anime'))
    expect(playEffect).toHaveBeenCalledOnce()

    act(() => useUIStore.getState().setAnimeLevel('anime'))
    act(() => useUIStore.getState().setAnimeLevel('off'))

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(anchor, 'fx-power-up')
  })

  it('asks again each time the level leaves Off', () => {
    mountAt('off')

    act(() => useUIStore.getState().setAnimeLevel('bold'))
    act(() => useUIStore.getState().setAnimeLevel('off'))
    act(() => useUIStore.getState().setAnimeLevel('bold'))

    expect(playEffect).toHaveBeenCalledTimes(2)
  })

  it('asks for fx-power-up when the level goes from Subtle to Bold', () => {
    const { anchor } = mountAt('subtle')

    act(() => useUIStore.getState().setAnimeLevel('bold'))

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(anchor, 'fx-power-up')
  })
})
