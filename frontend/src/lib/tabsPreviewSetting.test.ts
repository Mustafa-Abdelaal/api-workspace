import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREVIEW_TABS_KEY, readPreviewTabs, writePreviewTabs } from './tabsPreviewSetting'

describe('preview tabs setting', () => {
  beforeEach(() => localStorage.removeItem(PREVIEW_TABS_KEY))

  afterEach(() => {
    localStorage.removeItem(PREVIEW_TABS_KEY)
    vi.restoreAllMocks()
  })

  it('is on when nothing is stored', () => {
    expect(readPreviewTabs()).toBe(true)
  })

  it('stores off and reads it back as off', () => {
    writePreviewTabs(false)
    expect(localStorage.getItem(PREVIEW_TABS_KEY)).toBe('off')
    expect(readPreviewTabs()).toBe(false)
  })

  it('stores on and reads it back as on', () => {
    writePreviewTabs(false)
    writePreviewTabs(true)
    expect(localStorage.getItem(PREVIEW_TABS_KEY)).toBe('on')
    expect(readPreviewTabs()).toBe(true)
  })

  it('stays on when storage refuses reads', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readPreviewTabs()).toBe(true)
  })
})
