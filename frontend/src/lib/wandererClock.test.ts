import { describe, expect, it } from 'vitest'
import { currentLocalHour, discPositionAtHour, formatHourStamp, skyColorsAtHour } from './wandererClock'

describe('skyColorsAtHour', () => {
  it('returns the exact stop color at a keyframe hour', () => {
    expect(skyColorsAtHour(12)).toEqual({ top: 'rgb(191, 226, 255)', bottom: 'rgb(244, 248, 255)' })
  })

  it('interpolates halfway between two stops', () => {
    // Between h:0 (#141C42/#080B1E) and h:5 (#3A3B66/#7A5A78), t=0.5. JS's Math.round rounds
    // exact .5 boundaries up (unlike Python's banker's-rounding round()) — 50.5 -> 51.
    expect(skyColorsAtHour(2.5)).toEqual({ top: 'rgb(39, 44, 84)', bottom: 'rgb(65, 51, 75)' })
  })

  it('falls back to the first stop\'s raw hex for an hour beyond the last keyframe', () => {
    // Matches the reference artifact's own fallback branch exactly: it returns the stop's
    // hex string as-is rather than round-tripping through the rgb() mixer — harmless, since
    // canvas fillStyle accepts either format equally.
    expect(skyColorsAtHour(25)).toEqual({ top: '#141C42', bottom: '#080B1E' })
  })
})

describe('discPositionAtHour', () => {
  it('is at the sunrise start of the day arc (x=X_MIN, isSun=true)', () => {
    const pos = discPositionAtHour(6)
    expect(pos.isSun).toBe(true)
    expect(pos.xPercent).toBeCloseTo(8)
    expect(pos.yPercent).toBeCloseTo(((46 + 480) / 780) * 100)
  })

  it('is at solar noon — apex of the arc (highest point, mid-x)', () => {
    const pos = discPositionAtHour(12)
    expect(pos.isSun).toBe(true)
    expect(pos.xPercent).toBeCloseTo(50)
    expect(pos.yPercent).toBeCloseTo(((46 + 34) / 780) * 100)
  })

  it('is at sunset — end of the day arc', () => {
    const pos = discPositionAtHour(18)
    expect(pos.isSun).toBe(true)
    expect(pos.xPercent).toBeCloseTo(92)
    expect(pos.yPercent).toBeCloseTo(((46 + 480) / 780) * 100)
  })

  it('shows the moon at midnight, at the apex of the night arc', () => {
    const pos = discPositionAtHour(0)
    expect(pos.isSun).toBe(false)
    expect(pos.xPercent).toBeCloseTo(50)
    expect(pos.yPercent).toBeCloseTo(((46 + 34) / 780) * 100)
  })

  it('never sinks below the Y_MAX bound regardless of hour (arc-disappearing bug regression)', () => {
    const yMaxPercent = ((46 + 480) / 780) * 100
    const yMinPercent = ((46 + 34) / 780) * 100
    for (let h = 0; h <= 24; h += 0.5) {
      expect(discPositionAtHour(h).yPercent).toBeLessThanOrEqual(yMaxPercent + 1e-9)
      expect(discPositionAtHour(h).yPercent).toBeGreaterThanOrEqual(yMinPercent - 1e-9)
    }
  })
})

describe('formatHourStamp', () => {
  it('zero-pads single-digit hours and minutes', () => {
    expect(formatHourStamp(6.083)).toBe('06:05')
  })

  it('formats a typical afternoon hour', () => {
    expect(formatHourStamp(13.5)).toBe('13:30')
  })

  it('rolls minute-60 rounding over into the next hour', () => {
    // 13.999 * 60 minutes = 59.94 -> rounds to 60 -> should roll to 14:00, not 13:60
    expect(formatHourStamp(13.999)).toBe('14:00')
  })

  it('wraps hour 23 rolling over to hour 0', () => {
    expect(formatHourStamp(23.999)).toBe('00:00')
  })
})

describe('currentLocalHour', () => {
  it('returns a value within the valid 0-24 range', () => {
    const hour = currentLocalHour()
    expect(hour).toBeGreaterThanOrEqual(0)
    expect(hour).toBeLessThan(24)
  })
})
