import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSanctumDeviceName } from './constants'

describe('getSanctumDeviceName', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('returns the same per-client name on every call', () => {
    const first = getSanctumDeviceName()
    expect(first).toMatch(/^Web Browser · [0-9a-f]{8}$/)
    expect(getSanctumDeviceName()).toBe(first)
  })

  it('gives a client with cleared storage a new name instead of reusing another client\'s', () => {
    const first = getSanctumDeviceName()
    localStorage.clear()
    expect(getSanctumDeviceName()).not.toBe(first)
  })

  it('still returns a name when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(getSanctumDeviceName()).toMatch(/^Web Browser · [0-9a-f]{8}$/)
  })
})
