import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatTimestamp } from './journalUtils'

describe('formatTimestamp', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-20T15:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders time-only for an entry from today', () => {
    const result = formatTimestamp(new Date('2026-07-20T08:38:38Z').toISOString())
    expect(result).not.toContain(',')
    expect(result).toBe(new Date('2026-07-20T08:38:38Z').toLocaleTimeString(undefined, { hour12: false }))
  })

  it('prefixes the date for an entry from a previous day', () => {
    const iso = new Date('2026-07-18T15:00:00Z').toISOString()
    const result = formatTimestamp(iso)
    const expectedDay = new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    const expectedTime = new Date(iso).toLocaleTimeString(undefined, { hour12: false })
    expect(result).toBe(`${expectedDay}, ${expectedTime}`)
  })

  it('falls back to the raw string on an unparseable timestamp', () => {
    expect(formatTimestamp('not-a-date')).toBe('not-a-date')
  })
})
