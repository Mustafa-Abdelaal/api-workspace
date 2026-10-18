import { describe, expect, it } from 'vitest'
import { matchesEndpointQuery } from './endpointSearch'
import type { Endpoint } from '@/types/endpoint'

function endpoint(overrides: Partial<Endpoint> = {}): Endpoint {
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
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

describe('matchesEndpointQuery', () => {
  it('matches everything when the query is empty', () => {
    expect(matchesEndpointQuery(endpoint(), '')).toBe(true)
  })

  it('matches everything when the query is whitespace-only', () => {
    expect(matchesEndpointQuery(endpoint(), '   ')).toBe(true)
  })

  it('matches by path substring, case-insensitively', () => {
    expect(matchesEndpointQuery(endpoint({ path: '/users' }), 'USER')).toBe(true)
  })

  it('matches by name substring, case-insensitively', () => {
    expect(matchesEndpointQuery(endpoint({ name: 'Create User' }), 'create')).toBe(true)
  })

  it('does not match when neither name nor path contains the query', () => {
    expect(matchesEndpointQuery(endpoint({ name: 'Create User', path: '/users' }), 'zzznomatch')).toBe(false)
  })

  it('falls back to path when name is null', () => {
    expect(matchesEndpointQuery(endpoint({ name: null, path: '/posts' }), 'post')).toBe(true)
  })

  it('matches a non-contiguous fuzzy subsequence against the path', () => {
    expect(matchesEndpointQuery(endpoint({ name: null, path: '/tasks' }), 'tks')).toBe(true)
  })
})
