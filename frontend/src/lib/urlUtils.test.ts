import { describe, expect, it } from 'vitest'
import { combineBaseAndPath, getBasePathname, getParamsBasePath, stripBaseOverlap } from './urlUtils'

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
