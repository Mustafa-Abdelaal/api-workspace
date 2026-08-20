import { describe, it, expect, afterEach } from 'vitest'
import { isMacPlatform } from './platform'

describe('isMacPlatform', () => {
  const originalNavigator = globalThis.navigator

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true })
  })

  function mockNavigator(overrides: Partial<Navigator & { userAgentData?: { platform?: string } }>) {
    Object.defineProperty(globalThis, 'navigator', {
      value: { ...originalNavigator, ...overrides },
      configurable: true,
    })
  }

  it('returns true when userAgentData.platform is macOS', () => {
    mockNavigator({ userAgentData: { platform: 'macOS' }, platform: 'Linux x86_64' })
    expect(isMacPlatform()).toBe(true)
  })

  it('falls back to navigator.platform when userAgentData is absent', () => {
    mockNavigator({ userAgentData: undefined, platform: 'MacIntel' })
    expect(isMacPlatform()).toBe(true)
  })

  it('returns false on Linux', () => {
    mockNavigator({ userAgentData: undefined, platform: 'Linux x86_64', userAgent: 'X11; Linux x86_64' })
    expect(isMacPlatform()).toBe(false)
  })

  it('returns false on Windows', () => {
    mockNavigator({ userAgentData: undefined, platform: 'Win32', userAgent: 'Windows NT 10.0' })
    expect(isMacPlatform()).toBe(false)
  })
})
