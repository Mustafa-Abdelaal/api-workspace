import { describe, expect, it } from 'vitest'
import {
  isAuthorizationHeader,
  queryParamsFromUrl,
  scratchpadAuthType,
  scratchpadBody,
  scratchpadSaveTarget,
  scratchpadUrlPath,
} from './scratchpadSave'
import type { FormBodyRow } from '@/types/request'
import type { HttpMethod } from '@/types/endpoint'

describe('scratchpadSaveTarget', () => {
  const entries = [
    { environmentId: null, baseUrl: 'http://fallback.test' },
    { environmentId: 'env-dev', baseUrl: 'http://localhost:5199' },
    { environmentId: 'env-prod', baseUrl: 'https://api.example.com/v1' },
  ]

  it('keeps the path after the Base URL and selects the environment that resolves it', () => {
    expect(scratchpadSaveTarget('http://localhost:5199/books', '{{apiHost}}', entries, null)).toEqual({
      path: '/books',
      baseUrl: 'http://localhost:5199',
      switchToEnvironmentId: 'env-dev',
    })
  })

  it('does not switch when the current environment already resolves the host', () => {
    expect(scratchpadSaveTarget('https://api.example.com/v1/orders', '{{apiHost}}', entries, 'env-prod')).toEqual({
      path: '/orders',
      baseUrl: 'https://api.example.com/v1',
      switchToEnvironmentId: null,
    })
  })

  it('uses the Base URL resolved without an environment when none is selected', () => {
    expect(scratchpadSaveTarget('http://fallback.test/ping', '{{apiHost}}', entries, null)).toEqual({
      path: '/ping',
      baseUrl: 'http://fallback.test',
      switchToEnvironmentId: null,
    })
  })

  it('saves "/" for a URL that is the Base URL itself, and matches the host case-insensitively', () => {
    expect(scratchpadSaveTarget('HTTP://LOCALHOST:5199', null, entries, 'env-dev').path).toBe('/')
  })

  it('does not match a host that only shares a prefix', () => {
    expect(scratchpadSaveTarget('http://localhost:51990/books', null, entries, null)).toEqual({
      path: 'http://localhost:51990/books',
      baseUrl: null,
      switchToEnvironmentId: null,
    })
  })

  it('keeps the full URL when no Base URL matches', () => {
    expect(scratchpadSaveTarget('https://other.test/x', '{{apiHost}}', entries, 'env-dev').path).toBe('https://other.test/x')
  })

  it('keeps the full URL when only "no environment" matches but another environment is selected', () => {
    expect(scratchpadSaveTarget('http://fallback.test/ping', '{{apiHost}}', entries, 'env-dev').path).toBe('http://fallback.test/ping')
  })

  it('strips the raw Base URL a URL was typed with, in every environment', () => {
    expect(scratchpadSaveTarget('{{apiHost}}/books/:id', '{{apiHost}}/', entries, 'env-prod')).toEqual({
      path: '/books/:id',
      baseUrl: '{{apiHost}}',
      switchToEnvironmentId: null,
    })
  })
})

describe('queryParamsFromUrl / scratchpadUrlPath', () => {
  it('splits the query string off, keeping {{variables}} as typed', () => {
    const url = 'http://h.test/books?page=2&q={{term}}&flag'
    expect(scratchpadUrlPath(url)).toBe('http://h.test/books')
    expect(queryParamsFromUrl(url)).toEqual([
      { key: 'page', value: '2', enabled: true },
      { key: 'q', value: '{{term}}', enabled: true },
      { key: 'flag', value: '', enabled: true },
    ])
    expect(queryParamsFromUrl('http://h.test/books')).toEqual([])
  })
})

describe('scratchpadBody', () => {
  const rows: FormBodyRow[] = [{ id: 'r1', key: 'title', value: 'Dune', enabled: true }]

  it('keeps the body of a GET or DELETE, which can carry one', () => {
    expect(scratchpadBody('GET', 'raw', '{"a":1}', rows, undefined)).toEqual({ body: '{"a":1}', body_mode: 'raw' })
    expect(scratchpadBody('DELETE', 'raw', '{"a":1}', rows, undefined)).toEqual({ body: '{"a":1}', body_mode: 'raw' })
  })

  it('stores no body for a method without one', () => {
    expect(scratchpadBody('HEAD' as HttpMethod, 'raw', '{"a":1}', rows, undefined)).toEqual({ body: null, body_mode: null })
  })

  it('serializes the Form rows Send would dispatch', () => {
    expect(scratchpadBody('POST', undefined, '', rows, undefined)).toEqual({
      body: JSON.stringify({ title: 'Dune' }, null, 2),
      body_mode: 'form',
    })
  })

  it('keeps a Raw body as typed and an empty one as none', () => {
    expect(scratchpadBody('PUT', 'raw', 'plain text', undefined, undefined)).toEqual({ body: 'plain text', body_mode: 'raw' })
    expect(scratchpadBody('PUT', 'raw', '  ', undefined, undefined)).toEqual({ body: null, body_mode: 'raw' })
  })

  it('encodes urlencoded rows', () => {
    expect(scratchpadBody('POST', 'urlencoded', '', undefined, [{ id: 'u1', key: 'a b', value: 'c', enabled: true }])).toEqual({
      body: 'a%20b=c',
      body_mode: 'urlencoded',
    })
  })
})

describe('scratchpadAuthType', () => {
  it('inherits on the project\'s Base URL and when the project has none', () => {
    expect(scratchpadAuthType({ path: '/books', baseUrl: 'http://h.test', switchToEnvironmentId: null }, '{{apiHost}}')).toBe('inherit')
    expect(scratchpadAuthType({ path: 'https://x.test/a', baseUrl: null, switchToEnvironmentId: null }, null)).toBe('inherit')
    expect(scratchpadAuthType({ path: 'https://x.test/a', baseUrl: null, switchToEnvironmentId: null }, '  ')).toBe('inherit')
  })

  it('sends no auth to a host the project\'s Base URL does not cover', () => {
    expect(scratchpadAuthType({ path: 'https://x.test/a', baseUrl: null, switchToEnvironmentId: null }, '{{apiHost}}')).toBe('none')
  })
})

describe('isAuthorizationHeader', () => {
  it('matches any case and spacing, nothing else', () => {
    expect(isAuthorizationHeader(' AUTHORIZATION ')).toBe(true)
    expect(isAuthorizationHeader('Proxy-Authorization')).toBe(false)
  })
})
