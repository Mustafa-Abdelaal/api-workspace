import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearClockOverride, getClockOverride, setClockOverride, subscribeClockOverride } from './postboyClock'

describe('postboyClock', () => {
  afterEach(() => {
    clearClockOverride()
  })

  it('installs window.postboyClock with set/clear on module load', () => {
    expect(typeof window.postboyClock?.set).toBe('function')
    expect(typeof window.postboyClock?.clear).toBe('function')
  })

  it('returns null before any override is set', () => {
    expect(getClockOverride()).toBeNull()
  })

  it('pins the override hour via set()', () => {
    setClockOverride(14)
    expect(getClockOverride()).toBe(14)
  })

  it('the global window.postboyClock.set() drives the same override state', () => {
    window.postboyClock?.set(2)
    expect(getClockOverride()).toBe(2)
  })

  it('resets to null via clear()', () => {
    setClockOverride(2)
    clearClockOverride()
    expect(getClockOverride()).toBeNull()
  })

  it('notifies subscribers on set and clear', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeClockOverride(listener)
    setClockOverride(9)
    clearClockOverride()
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
  })

  it('stops notifying after unsubscribe', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeClockOverride(listener)
    unsubscribe()
    setClockOverride(9)
    expect(listener).not.toHaveBeenCalled()
  })
})
