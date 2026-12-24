import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WHATS_NEW, WHATS_NEW_SEEN_KEY, hasUnseenWhatsNew, markWhatsNewSeen } from './whatsNew'

describe('whats new list', () => {
  beforeEach(() => localStorage.removeItem(WHATS_NEW_SEEN_KEY))

  afterEach(() => {
    localStorage.removeItem(WHATS_NEW_SEEN_KEY)
    vi.restoreAllMocks()
  })

  it('is unseen on a browser that never opened it', () => {
    expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toBeNull()
    expect(hasUnseenWhatsNew()).toBe(true)
  })

  it('stores the newest entry id and is seen afterwards', () => {
    markWhatsNewSeen()
    expect(localStorage.getItem(WHATS_NEW_SEEN_KEY)).toBe(WHATS_NEW[0].id)
    expect(hasUnseenWhatsNew()).toBe(false)
  })

  it('is unseen again when the stored id is an older entry', () => {
    localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW[1].id)
    expect(hasUnseenWhatsNew()).toBe(true)
  })

  it('stays unseen when storage refuses reads', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(hasUnseenWhatsNew()).toBe(true)
  })

  it('does not throw when storage refuses the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => markWhatsNewSeen()).not.toThrow()
    expect(hasUnseenWhatsNew()).toBe(true)
  })

  it('lists the entries newest first and every id once', () => {
    const dates = WHATS_NEW.map((entry) => entry.date)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(new Set(WHATS_NEW.map((entry) => entry.id)).size).toBe(WHATS_NEW.length)
  })
})
