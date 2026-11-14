import { describe, expect, it } from 'vitest'
import { endpointStepLabel } from './endpointStepLabel'

describe('endpointStepLabel', () => {
  it('uses METHOD + path when two endpoints share the name', () => {
    const endpoint = { method: 'POST' as const, path: '/api/v1/carts', name: 'Store a newly created resource in storage' }
    const other = { method: 'POST' as const, path: '/api/v1/orders', name: 'Store a newly created resource in storage' }
    expect(endpointStepLabel(endpoint, [endpoint, other])).toBe('POST /api/v1/carts')
  })

  it('compares shared names trimmed and ignoring case', () => {
    const endpoint = { method: 'POST' as const, path: '/api/v1/carts', name: 'Store it ' }
    const other = { method: 'POST' as const, path: '/api/v1/orders', name: 'store it' }
    expect(endpointStepLabel(endpoint, [endpoint, other])).toBe('POST /api/v1/carts')
  })

  it('keeps a name no other endpoint uses', () => {
    const endpoint = { method: 'POST' as const, path: '/api/v1/login', name: 'Sign in' }
    const other = { method: 'GET' as const, path: '/api/v1/users', name: 'List users' }
    expect(endpointStepLabel(endpoint, [endpoint, other])).toBe('Sign in')
  })

  it('uses METHOD + path for a null or blank name', () => {
    expect(endpointStepLabel({ method: 'GET', path: '/users', name: null }, [])).toBe('GET /users')
    expect(endpointStepLabel({ method: 'GET', path: '/users', name: '  ' }, [])).toBe('GET /users')
  })

  it('keeps the name when the list is empty', () => {
    const endpoint = { method: 'POST' as const, path: '/api/v1/login', name: 'Sign in' }
    expect(endpointStepLabel(endpoint, [])).toBe('Sign in')
  })
})
