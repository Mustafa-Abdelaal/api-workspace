import { describe, expect, it } from 'vitest'
import { isForbiddenHeaderName } from './forbiddenHeaders'

describe('isForbiddenHeaderName', () => {
  it('flags well-known forbidden header names', () => {
    expect(isForbiddenHeaderName('Cookie')).toBe(true)
    expect(isForbiddenHeaderName('Host')).toBe(true)
    expect(isForbiddenHeaderName('Origin')).toBe(true)
    expect(isForbiddenHeaderName('Referer')).toBe(true)
    expect(isForbiddenHeaderName('Connection')).toBe(true)
    expect(isForbiddenHeaderName('Content-Length')).toBe(true)
  })

  it('matches case-insensitively and trims whitespace', () => {
    expect(isForbiddenHeaderName('cookie')).toBe(true)
    expect(isForbiddenHeaderName('  COOKIE  ')).toBe(true)
  })

  it('flags Proxy- and Sec- prefixed headers', () => {
    expect(isForbiddenHeaderName('Proxy-Authorization')).toBe(true)
    expect(isForbiddenHeaderName('Sec-Fetch-Mode')).toBe(true)
  })

  it('does not flag ordinary application headers', () => {
    expect(isForbiddenHeaderName('Content-Type')).toBe(false)
    expect(isForbiddenHeaderName('Authorization')).toBe(false)
    expect(isForbiddenHeaderName('X-API-Key')).toBe(false)
    expect(isForbiddenHeaderName('Accept')).toBe(false)
  })

  it('does not flag an empty or blank key', () => {
    expect(isForbiddenHeaderName('')).toBe(false)
    expect(isForbiddenHeaderName('   ')).toBe(false)
  })
})
