import { describe, expect, it } from 'vitest'
import { matchesEndpointQuery, endpointQueryScore, matchesSidebarFilter } from './endpointSearch'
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

describe('matchesSidebarFilter', () => {
  it('behaves as matchesEndpointQuery when no readiness ids are given', () => {
    const users = endpoint({ id: 'ep-1', name: 'List users', path: '/users' })
    const orders = endpoint({ id: 'ep-2', name: null, path: '/orders' })

    expect(matchesSidebarFilter(users, 'users')).toBe(matchesEndpointQuery(users, 'users'))
    expect(matchesSidebarFilter(users, 'users')).toBe(true)
    expect(matchesSidebarFilter(orders, 'users')).toBe(matchesEndpointQuery(orders, 'users'))
    expect(matchesSidebarFilter(orders, 'users')).toBe(false)
  })

  it('excludes an endpoint the readiness gap does not list even when the text matches', () => {
    expect(matchesSidebarFilter(endpoint({ id: 'ep-2', path: '/users' }), 'users', ['ep-1'])).toBe(false)
  })

  it('excludes a listed endpoint whose text does not match', () => {
    expect(matchesSidebarFilter(endpoint({ id: 'ep-1', path: '/users' }), 'zzznomatch', ['ep-1'])).toBe(false)
  })

  it('keeps only the listed endpoints under an empty query', () => {
    expect(matchesSidebarFilter(endpoint({ id: 'ep-1', path: '/users' }), '', ['ep-1'])).toBe(true)
    expect(matchesSidebarFilter(endpoint({ id: 'ep-2', path: '/orders' }), '', ['ep-1'])).toBe(false)
  })
})

describe('endpointQueryScore', () => {
  it('scores a multi-word query against the name', () => {
    expect(
      endpointQueryScore(endpoint({ name: 'Add item to cart', path: '/cart/items' }), 'add item cart'),
    ).not.toBeNull()
  })

  it('matches method plus path', () => {
    expect(endpointQueryScore(endpoint({ method: 'GET', path: '/orders' }), 'get /orders')).not.toBeNull()
  })

  it('does not match the wrong method', () => {
    expect(endpointQueryScore(endpoint({ method: 'GET', path: '/users' }), 'post')).toBeNull()
  })

  it('ranks an exact name above a scattered match on the path', () => {
    const exact = endpointQueryScore(endpoint({ name: 'add item cart', path: '/something' }), 'add item cart')
    const scattered = endpointQueryScore(
      endpoint({ name: null, path: '/x/add item cart y' }),
      'add item cart',
    )
    expect(exact).toBe(1000)
    expect(scattered).not.toBeNull()
    expect(scattered!).toBeLessThan(1000)
  })

  it('returns 0 for an empty query', () => {
    expect(endpointQueryScore(endpoint(), '')).toBe(0)
  })

  it('finds an endpoint by words in any order, method included', () => {
    const orders = endpoint({ method: 'GET', name: 'Orders stats', path: '/orders/stats' })
    expect(endpointQueryScore(orders, 'stats orders')).not.toBeNull()
    expect(endpointQueryScore(orders, 'GET /orders')).not.toBeNull()
    const invoices = endpoint({ method: 'POST', name: 'Invoices cancel', path: '/invoices/cancel' })
    expect(endpointQueryScore(invoices, 'cancel invoices')).not.toBeNull()
    expect(endpointQueryScore(invoices, 'POST invoices')).not.toBeNull()
    expect(endpointQueryScore(invoices, 'DELETE invoices')).toBeNull()
  })
})
