import { describe, expect, it } from 'vitest'
import {
  redactSharedRequest,
  dedupeProjectDefaultHeaders,
  getVisibleProjectDefaultHeaders,
  normalizeHeaderKey,
  setHeader,
} from './headerDedupe'
import { appendQueryParams } from '@/lib/urlUtils'
import type { ProjectDefaultHeader } from '@/types/project'

function makeHeader(overrides: Partial<ProjectDefaultHeader> = {}): ProjectDefaultHeader {
  return {
    id: 'dh-1',
    project_id: 'proj-1',
    key: 'Content-Type',
    value: 'application/json',
    order: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

describe('normalizeHeaderKey', () => {
  it('trims and lowercases the key', () => {
    expect(normalizeHeaderKey('  Content-Type  ')).toBe('content-type')
  })
})

describe('dedupeProjectDefaultHeaders', () => {
  it('keeps a single header unchanged', () => {
    const headers = [makeHeader()]
    expect(dedupeProjectDefaultHeaders(headers)).toEqual(headers)
  })

  it('drops a later duplicate that only differs by key case', () => {
    const first = makeHeader({ id: 'dh-1', key: 'Content-Type' })
    const second = makeHeader({ id: 'dh-2', key: 'content-type', value: 'text/plain' })

    expect(dedupeProjectDefaultHeaders([first, second])).toEqual([first])
  })

  it('drops a later duplicate that only differs by surrounding whitespace', () => {
    const first = makeHeader({ id: 'dh-1', key: 'Accept' })
    const second = makeHeader({ id: 'dh-2', key: ' Accept ' })

    expect(dedupeProjectDefaultHeaders([first, second])).toEqual([first])
  })

  it('keeps headers with genuinely distinct keys', () => {
    const headers = [makeHeader({ key: 'Content-Type' }), makeHeader({ id: 'dh-2', key: 'Accept' })]
    expect(dedupeProjectDefaultHeaders(headers)).toEqual(headers)
  })
})

describe('getVisibleProjectDefaultHeaders', () => {
  it('dedupes duplicate project defaults before suppressing by own headers', () => {
    const first = makeHeader({ id: 'dh-1', key: 'Content-Type' })
    const second = makeHeader({ id: 'dh-2', key: 'content-type' })

    expect(getVisibleProjectDefaultHeaders([first, second], [])).toEqual([first])
  })

  it('suppresses a default header whose key an own header already overrides', () => {
    const headers = [makeHeader({ key: 'Content-Type' })]
    expect(getVisibleProjectDefaultHeaders(headers, [{ key: 'content-type' }])).toEqual([])
  })

  it('is unaffected by own headers with no matching key', () => {
    const headers = [makeHeader({ key: 'Content-Type' })]
    expect(getVisibleProjectDefaultHeaders(headers, [{ key: 'Authorization' }])).toEqual(headers)
  })
})

describe('setHeader', () => {
  it('adds a new key when none matches', () => {
    const headers: Record<string, string> = {}
    setHeader(headers, 'Content-Type', 'application/json')
    expect(headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it('overwrites an exact-case existing key instead of adding a duplicate', () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    setHeader(headers, 'Content-Type', 'application/xml')
    expect(headers).toEqual({ 'Content-Type': 'application/xml' })
  })

  it('replaces a differently-cased existing key rather than leaving both on the wire (F-H1)', () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    setHeader(headers, 'content-type', 'application/xml')
    expect(headers).toEqual({ 'content-type': 'application/xml' })
    expect(Object.keys(headers)).toHaveLength(1)
  })

  it('replaces a key differing only by surrounding whitespace', () => {
    const headers: Record<string, string> = { ' Accept ': 'text/plain' }
    setHeader(headers, 'Accept', 'application/json')
    expect(headers).toEqual({ Accept: 'application/json' })
    expect(Object.keys(headers)).toHaveLength(1)
  })

  it('leaves unrelated keys untouched', () => {
    const headers: Record<string, string> = { Authorization: 'Bearer x' }
    setHeader(headers, 'Content-Type', 'application/json')
    expect(headers).toEqual({ Authorization: 'Bearer x', 'Content-Type': 'application/json' })
  })
})

describe('redactSharedRequest', () => {
  it('masks Authorization and the given credential headers and query params, leaving everything else', () => {
    const shared = redactSharedRequest(
      { method: 'GET', url: 'https://h/users?page=2&api%5Fkey=abc&key=xyz#top', headers: { authorization: 'Bearer t', 'x-key': 'k', Accept: 'a' }, body: null },
      { headers: ['X-Key'], query: ['api_key', 'key'] },
    )
    expect(shared.headers).toEqual({ authorization: '[redacted]', 'x-key': '[redacted]', Accept: 'a' })
    expect(shared.url).toBe('https://h/users?page=2&api%5Fkey=[redacted]&key=[redacted]#top')
    expect(shared.method).toBe('GET')
  })

  it('also masks a credential appended after a #fragment', () => {
    expect(redactSharedRequest({ url: 'https://h/x?a=1#top&api_key=secret', headers: {} }, { headers: [], query: ['api_key'] }).url)
      .toBe('https://h/x?a=1#top&api_key=[redacted]')
  })

  it('masks a credential that appendQueryParams put inside a fragment on a URL with no query', () => {
    const built = appendQueryParams('https://h/x#top', { api_key: 'secret' })
    expect(built).toBe('https://h/x#top?api_key=secret')
    expect(redactSharedRequest({ url: built, headers: {} }, { headers: [], query: ['api_key'] }).url).toBe('https://h/x#top?api_key=[redacted]')
  })

  it('leaves a URL with no query untouched', () => {
    expect(redactSharedRequest({ url: 'https://h/users', headers: {} }, { headers: [], query: ['key'] }).url).toBe('https://h/users')
  })
})
