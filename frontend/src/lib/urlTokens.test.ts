import { describe, expect, it } from 'vitest'
import {
  parseUrlTokens,
  extractUrlTokens,
  describeUnresolvedUrl,
  describeMissingHost,
  extractPathParamKeys,
  applyPathParams,
  pickPathParams,
} from './urlTokens'

describe('parseUrlTokens', () => {
  it('returns a single text part for a plain URL', () => {
    expect(parseUrlTokens('https://api.example.com/tasks')).toEqual([
      { type: 'text', content: 'https://api.example.com/tasks' },
    ])
  })

  it('parses a {{var}} token as a var part', () => {
    expect(parseUrlTokens('{{baseUrl}}/tasks')).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'text', content: '/tasks' },
    ])
  })

  it('parses a bare {token} as a pathParam part', () => {
    expect(parseUrlTokens('/tasks/{id}')).toEqual([
      { type: 'text', content: '/tasks/' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('parses a URL mixing a {{var}} and a bare {token}', () => {
    expect(parseUrlTokens('{{baseUrl}}/tasks/{id}')).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'text', content: '/tasks/' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('parses multiple bare path params', () => {
    expect(parseUrlTokens('/projects/{projectId}/tasks/{id}')).toEqual([
      { type: 'text', content: '/projects/' },
      { type: 'pathParam', token: 'projectId' },
      { type: 'text', content: '/tasks/' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('does not double-count a {{var}} as a pathParam when adjacent to a bare token', () => {
    const parts = parseUrlTokens('{{baseUrl}}{id}')
    expect(parts).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('trims whitespace inside braces', () => {
    expect(parseUrlTokens('{{ baseUrl }}/{ id }')).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'text', content: '/' },
      { type: 'pathParam', token: 'id' },
    ])
  })
})

describe('extractUrlTokens', () => {
  it('collects vars and pathParams separately, in order', () => {
    expect(extractUrlTokens('{{baseUrl}}/projects/{projectId}/tasks/{id}')).toEqual({
      vars: ['baseUrl'],
      pathParams: ['projectId', 'id'],
    })
  })

  it('returns empty arrays for a plain URL', () => {
    expect(extractUrlTokens('https://api.example.com/tasks')).toEqual({ vars: [], pathParams: [] })
  })
})

describe('describeUnresolvedUrl', () => {
  it('returns null for a plain URL', () => {
    expect(describeUnresolvedUrl('https://api.example.com/tasks')).toBeNull()
  })

  it('names an unresolved {{var}} token', () => {
    const message = describeUnresolvedUrl('{{baseUrl}}/tasks')
    expect(message).toContain('{{baseUrl}}')
  })

  it('names multiple unresolved {{var}} tokens', () => {
    const message = describeUnresolvedUrl('{{baseUrl}}/{{version}}/tasks')
    expect(message).toContain('{{baseUrl}}')
    expect(message).toContain('{{version}}')
  })

  it('names a bare {token} path parameter and suggests {{token}} syntax', () => {
    const message = describeUnresolvedUrl('/tasks/{id}')
    expect(message).toContain('{id}')
    expect(message).toContain('{{id}}')
  })

  it('prioritizes an unresolved {{var}} message over a bare {token} when both are present', () => {
    const message = describeUnresolvedUrl('{{baseUrl}}/tasks/{id}')
    expect(message).toContain('{{baseUrl}}')
    expect(message).not.toContain('path parameter')
  })
})

describe('extractPathParamKeys', () => {
  it('finds :name segments in order, once each', () => {
    expect(extractPathParamKeys('{{baseUrl}}api/v1/pos/cart/:cart/items/:item/:cart')).toEqual(['cart', 'item'])
  })

  it('matches a :name segment right before a query string', () => {
    expect(extractPathParamKeys('/cart/:cart?expand=1')).toEqual(['cart'])
  })

  it('ignores a port, the scheme, and colons in the query string or fragment', () => {
    expect(extractPathParamKeys('https://api.example.com:8080/items?at=10:30#x/:y')).toEqual([])
  })

  it('ignores a colon that does not start a path segment', () => {
    expect(extractPathParamKeys('/files/a:b')).toEqual([])
  })
})

describe('applyPathParams', () => {
  it('replaces each :name segment with its value, leaving the query string untouched', () => {
    expect(applyPathParams('/cart/:cart/items?at=/:x', { cart: '42', x: 'no' })).toBe('/cart/42/items?at=/:x')
  })

  it('leaves a :name with an empty or missing value in place', () => {
    expect(applyPathParams('/a/:one/b/:two', { one: '' })).toBe('/a/:one/b/:two')
  })

  it('returns the url unchanged when no values are given', () => {
    expect(applyPathParams('/cart/:cart', null)).toBe('/cart/:cart')
  })
})

describe('pickPathParams', () => {
  it('keeps only keys still in the url and seeds new keys as empty', () => {
    expect(pickPathParams('/cart/:cart/items/:item', { cart: '42', removed: 'x' })).toEqual({ cart: '42', item: '' })
  })

  it('coerces a null value to an empty string', () => {
    expect(pickPathParams('/cart/:cart', { cart: null })).toEqual({ cart: '' })
  })

  it('returns null when the url has no path params', () => {
    expect(pickPathParams('/items', { cart: '42' })).toBeNull()
  })
})

describe('describeMissingHost', () => {
  it('explains a URL that is only a path, naming the path and the Base URL fix', () => {
    const message = describeMissingHost('/health?verbose=1')
    expect(message).toContain('no host')
    expect(message).toContain('(/health)')
    expect(message).toContain('Set a Base URL in Project Settings')
    expect(message).toContain('type a full URL')
  })

  it.each([
    ['a full URL', 'https://api.example.com/health'],
    ['a scheme-less host', 'api.example.com/health'],
    ['a host with a port', 'localhost:8000/health'],
    ['a protocol-relative URL', '//api.example.com/health'],
    ['a leading variable', '{{baseUrl}}/health'],
    ['an empty URL', ''],
  ])('returns null for %s', (_label, url) => {
    expect(describeMissingHost(url)).toBeNull()
  })
})
