import { describe, expect, it } from 'vitest'
import {
  appendQueryParams,
  combineBaseAndPath,
  formatBaseUrlHost,
  hasUnresolvedVariable,
  getBasePathname,
  getParamsBasePath,
  isPrivateHost,
  stripBaseOverlap,
} from './urlUtils'

describe('appendQueryParams', () => {
  it('returns the url unchanged when params is empty', () => {
    expect(appendQueryParams('https://api.example.com/items', {})).toBe('https://api.example.com/items')
  })

  it('appends with a leading ? when the url has no query string', () => {
    expect(appendQueryParams('https://api.example.com/items', { api_key: 'abc' })).toBe(
      'https://api.example.com/items?api_key=abc',
    )
  })

  it('appends with a leading & when the url already has a query string', () => {
    expect(appendQueryParams('https://api.example.com/items?page=1', { api_key: 'abc' })).toBe(
      'https://api.example.com/items?page=1&api_key=abc',
    )
  })

  it('joins multiple params with &, in insertion order', () => {
    expect(appendQueryParams('https://api.example.com/items', { a: '1', b: '2' })).toBe(
      'https://api.example.com/items?a=1&b=2',
    )
  })

  it('URI-encodes both keys and values', () => {
    expect(appendQueryParams('https://api.example.com/items', { 'a key': 'a value&b' })).toBe(
      'https://api.example.com/items?a%20key=a%20value%26b',
    )
  })
})

describe('getParamsBasePath', () => {
  it('strips the query string', () => {
    expect(getParamsBasePath('/items?foo=bar')).toBe('/items')
  })

  it('returns the url unchanged when there is no query string', () => {
    expect(getParamsBasePath('/items')).toBe('/items')
  })
})

describe('getBasePathname', () => {
  it('returns the pathname with trailing slash stripped', () => {
    expect(getBasePathname('https://api.example.com/v1/')).toBe('/v1')
  })

  it('returns empty string for a base with no path', () => {
    expect(getBasePathname('https://api.example.com')).toBe('')
  })

  it('returns empty string for an empty or unresolvable base', () => {
    expect(getBasePathname('')).toBe('')
    expect(getBasePathname('{{baseUrl}}')).toBe('')
  })
})

describe('stripBaseOverlap', () => {
  it('strips the overlapping base path segment from the front of path', () => {
    expect(stripBaseOverlap('/v1/items', '/v1')).toBe('/items')
  })

  it('returns "/" when path exactly equals the base path', () => {
    expect(stripBaseOverlap('/v1', '/v1')).toBe('/')
  })

  it('returns path unchanged when there is no overlap', () => {
    expect(stripBaseOverlap('/items', '/v1')).toBe('/items')
  })

  it('returns path unchanged when basePathname is empty or root', () => {
    expect(stripBaseOverlap('/items', '')).toBe('/items')
    expect(stripBaseOverlap('/items', '/')).toBe('/items')
  })
})

describe('combineBaseAndPath', () => {
  it('joins a base with no path and a plain path with a single slash', () => {
    expect(combineBaseAndPath('https://api.example.com', 'items')).toBe(
      'https://api.example.com/items',
    )
  })

  it('dedupes the base path segment when the path repeats it (the RX regression)', () => {
    const base = 'https://rx-dev.isupply.tech/isupply-development/api/'
    const path = '/isupply-development/api/v1/dashboard'
    expect(combineBaseAndPath(base, path)).toBe(
      'https://rx-dev.isupply.tech/isupply-development/api/v1/dashboard',
    )
  })

  it('does not dedupe when the path does not actually overlap the base path', () => {
    expect(combineBaseAndPath('https://api.example.com/v1', '/v1-items')).toBe(
      'https://api.example.com/v1/v1-items',
    )
  })

  it('passes an unresolved {{baseUrl}} template through as a literal prefix', () => {
    expect(combineBaseAndPath('{{baseUrl}}', '/items')).toBe('{{baseUrl}}/items')
  })

  it('falls back to naive concatenation for an invalid base URL', () => {
    expect(combineBaseAndPath('not-a-url', '/items')).toBe('not-a-url/items')
  })

  it('returns path unchanged when base is empty', () => {
    expect(combineBaseAndPath('', '/items')).toBe('/items')
  })
})

describe('isPrivateHost', () => {
  it('treats localhost and its subdomains as private', () => {
    expect(isPrivateHost('http://localhost:5173/api')).toBe(true)
    expect(isPrivateHost('http://api.localhost/api')).toBe(true)
  })

  it('treats loopback and RFC1918 IPv4 ranges as private', () => {
    expect(isPrivateHost('http://127.0.0.1:8000')).toBe(true)
    expect(isPrivateHost('http://10.0.4.2/api')).toBe(true)
    expect(isPrivateHost('http://192.168.1.50:3000')).toBe(true)
    expect(isPrivateHost('http://172.16.0.1')).toBe(true)
    expect(isPrivateHost('http://172.31.255.254')).toBe(true)
    expect(isPrivateHost('http://169.254.1.1')).toBe(true)
  })

  it('does not treat 172.x outside the 16-31 second octet as private', () => {
    expect(isPrivateHost('http://172.15.0.1')).toBe(false)
    expect(isPrivateHost('http://172.32.0.1')).toBe(false)
  })

  it('treats IPv6 loopback, link-local, and unique-local as private', () => {
    expect(isPrivateHost('http://[::1]:8000')).toBe(true)
    expect(isPrivateHost('http://[fe80::1]/api')).toBe(true)
    expect(isPrivateHost('http://[fd12:3456:789a::1]')).toBe(true)
  })

  it('treats public hosts as not private', () => {
    expect(isPrivateHost('https://api.example.com')).toBe(false)
    expect(isPrivateHost('https://rx-dev.isupply.tech/isupply-development/api')).toBe(false)
    expect(isPrivateHost('http://8.8.8.8')).toBe(false)
  })

  it('returns false for an unresolvable URL (e.g. unresolved {{baseUrl}})', () => {
    expect(isPrivateHost('{{baseUrl}}/items')).toBe(false)
  })
})

describe('formatBaseUrlHost', () => {
  it.each([
    ['https://api.staging.example.com', 'api.staging.example.com'],
    ['https://api.example.com/', 'api.example.com'],
    ['http://localhost:8010/api/', 'localhost:8010/api'],
    ['https://rx-dev.isupply.tech/isupply-development/api', 'rx-dev.isupply.tech/isupply-development/api'],
    ['  https://api.example.com  ', 'api.example.com'],
  ])('shows %s as %s', (input, expected) => {
    expect(formatBaseUrlHost(input)).toBe(expected)
  })

  it('returns a value with an unresolved {{variable}} as written', () => {
    expect(formatBaseUrlHost('{{base_url}}')).toBe('{{base_url}}')
    expect(formatBaseUrlHost('https://{{host}}/api/')).toBe('https://{{host}}/api/')
  })
})

describe('hasUnresolvedVariable', () => {
  it('detects a {{variable}} token', () => {
    expect(hasUnresolvedVariable('{{base_url}}/api')).toBe(true)
    expect(hasUnresolvedVariable('https://api.example.com')).toBe(false)
  })
})
