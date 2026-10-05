import { describe, expect, it } from 'vitest'
import { formatExactTime, formatRelativeTime } from './formatTime'

const NOW = new Date('2026-10-05T12:00:00Z').getTime()
const ago = (ms: number) => new Date(NOW - ms).toISOString()
const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('formatRelativeTime', () => {
  it('says "just now" inside the first minute', () => {
    expect(formatRelativeTime(ago(20 * 1000), NOW)).toBe('just now')
  })

  it('counts minutes, hours and days', () => {
    expect(formatRelativeTime(ago(5 * MIN), NOW)).toBe('5 minutes ago')
    expect(formatRelativeTime(ago(1 * HOUR), NOW)).toBe('1 hour ago')
    expect(formatRelativeTime(ago(3 * HOUR), NOW)).toBe('3 hours ago')
    expect(formatRelativeTime(ago(1 * DAY), NOW)).toBe('yesterday')
    expect(formatRelativeTime(ago(4 * DAY), NOW)).toBe('4 days ago')
  })

  it('falls back to the date after a week, adding the year only when it differs', () => {
    expect(formatRelativeTime(ago(21 * DAY), NOW)).toBe('Sep 14')
    expect(formatRelativeTime(new Date('2025-03-02T12:00:00Z').toISOString(), NOW)).toBe('Mar 2, 2025')
  })

  it('returns an unparseable value untouched', () => {
    expect(formatRelativeTime('not a date', NOW)).toBe('not a date')
  })
})

describe('formatExactTime', () => {
  it('formats a valid timestamp with date and time', () => {
    expect(formatExactTime('2026-10-05T12:00:00Z')).toMatch(/2026/)
  })

  it('returns an unparseable value untouched', () => {
    expect(formatExactTime('nope')).toBe('nope')
  })
})
