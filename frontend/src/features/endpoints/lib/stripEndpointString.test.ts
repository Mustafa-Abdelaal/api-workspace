import { describe, expect, it } from 'vitest'
import { stripStringFromEndpoint } from './stripEndpointString'
import type { Endpoint } from '@/types/endpoint'

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    project_id: 'proj-1',
    folder_id: null,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    order: 0,
    method: 'GET',
    path: '/users',
    name: null,
    description: null,
    auth_type: 'none',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('stripStringFromEndpoint', () => {
  it('strips the search string from path only', () => {
    const endpoint = makeEndpoint({ path: '{{tenant.url}}login' })
    const result = stripStringFromEndpoint(endpoint, '{{tenant.url}}')
    expect(result).toEqual({ path: 'login' })
  })

  it('strips from query_params keys and values', () => {
    const endpoint = makeEndpoint({
      query_params: [
        { key: 'tenant.url_id', value: 'x', enabled: true },
        { key: 'page', value: '{{tenant.url}}/1', enabled: true },
      ],
    })
    const result = stripStringFromEndpoint(endpoint, '{{tenant.url}}')
    expect(result).toEqual({
      query_params: [
        { key: 'tenant.url_id', value: 'x', enabled: true },
        { key: 'page', value: '/1', enabled: true },
      ],
    })
  })

  it('strips from header keys and values', () => {
    const endpoint = makeEndpoint({
      headers: [{ key: 'X-{{tenant.url}}', value: '{{tenant.url}}abc', enabled: true }],
    })
    const result = stripStringFromEndpoint(endpoint, '{{tenant.url}}')
    expect(result).toEqual({
      headers: [{ key: 'X-', value: 'abc', enabled: true }],
    })
  })

  it('strips from every string field of auth_config', () => {
    const endpoint = makeEndpoint({
      auth_type: 'basic',
      auth_config: {
        type: 'basic',
        username: '{{tenant.url}}user',
        password: 'pw',
      },
    })
    const result = stripStringFromEndpoint(endpoint, '{{tenant.url}}')
    expect(result).toEqual({
      auth_config: { type: 'basic', username: 'user', password: 'pw' },
    })
  })

  it('returns a single payload when the string appears in multiple fields at once', () => {
    const endpoint = makeEndpoint({
      path: '{{tenant.url}}login',
      headers: [{ key: 'X', value: '{{tenant.url}}', enabled: true }],
    })
    const result = stripStringFromEndpoint(endpoint, '{{tenant.url}}')
    expect(result).toEqual({
      path: 'login',
      headers: [{ key: 'X', value: '', enabled: true }],
    })
  })

  it('returns null when the endpoint contains no occurrence', () => {
    const endpoint = makeEndpoint({ path: '/users' })
    expect(stripStringFromEndpoint(endpoint, '{{tenant.url}}')).toBeNull()
  })

  it('returns null for a blank search string', () => {
    const endpoint = makeEndpoint({ path: '{{tenant.url}}login' })
    expect(stripStringFromEndpoint(endpoint, '')).toBeNull()
  })
})
