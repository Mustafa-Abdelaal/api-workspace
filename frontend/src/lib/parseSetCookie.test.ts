import { describe, expect, it } from 'vitest'
import { parseResponseCookies, parseSetCookie } from './parseSetCookie'

describe('parseSetCookie', () => {
  it('reads the name, value and every attribute', () => {
    expect(
      parseSetCookie('sid=abc123; Domain=example.com; Path=/app; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Secure; HttpOnly; SameSite=Lax'),
    ).toEqual({
      name: 'sid',
      value: 'abc123',
      domain: 'example.com',
      path: '/app',
      expires: 'Wed, 21 Oct 2026 07:28:00 GMT',
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    })
  })

  it('keeps an equals sign inside the value', () => {
    expect(parseSetCookie('token=a=b==')?.value).toBe('a=b==')
  })

  it('shows Max-Age in place of Expires when both come', () => {
    expect(parseSetCookie('a=1; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Max-Age=60')?.expires).toBe('Max-Age=60')
  })

  it('leaves absent attributes empty and flags off', () => {
    expect(parseSetCookie('a=1')).toMatchObject({ domain: null, path: null, expires: null, secure: false, httpOnly: false, sameSite: null })
  })

  it('rejects a line without a name=value pair', () => {
    expect(parseSetCookie('Secure; HttpOnly')).toBeNull()
    expect(parseSetCookie('=value')).toBeNull()
  })
})

describe('parseResponseCookies', () => {
  it('splits the proxy-joined header on newlines, whatever the header name casing', () => {
    const cookies = parseResponseCookies({ 'set-cookie': 'a=1; Path=/\nb=2; Secure' })
    expect(cookies.map((c) => c.name)).toEqual(['a', 'b'])
  })

  it('is empty without a Set-Cookie header', () => {
    expect(parseResponseCookies({ 'Content-Type': 'text/plain' })).toEqual([])
  })
})
