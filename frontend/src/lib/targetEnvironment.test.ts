import { describe, expect, it } from 'vitest'
import { addressFollowsEnvironment, buildTokenKeyTest } from './targetEnvironment'

describe('buildTokenKeyTest', () => {
  it('knows a token by its name or by what it is used for', () => {
    const isTokenKey = buildTokenKeyTest({
      authConfigs: [{ type: 'api_key', keyVariable: 'partner' }],
      loginTokenKeys: ['{{ticket}}'],
      headers: [{ key: 'Authorization', value: 'Bearer {{pass}}' }, { key: 'X-Tenant', value: '{{tenant}}' }],
      url: '/orders?access_token={{q}}&page={{page}}',
      queryParams: [{ key: 'api_key', value: '{{k}}' }],
    })

    expect(['partner', 'ticket', 'pass', 'q', 'k', 'token', 'refresh_token', 'apiKey', 'session_id'].filter(isTokenKey)).toHaveLength(9)
    expect(['tenant', 'page', 'baseUrl', 'tokenUrl', 'password', 'username'].filter(isTokenKey)).toEqual([])
  })
})

describe('addressFollowsEnvironment', () => {
  const staging = {
    environment: { paymentsUrl: 'https://pay.staging.example.com', port: '8443' },
    overrideRows: [{ key: 'tenant', value: 'acme', environment_id: 'env-2' }, { key: 'shared', value: 'x' }],
    environmentId: 'env-2',
  }
  const follows = (template: string, finalUrl: string) => addressFollowsEnvironment(template, finalUrl, 'https://staging.example.com', staging)

  it('accepts the Base URL, or a host the environment itself fills in', () => {
    expect(follows('/orders', 'https://staging.example.com/orders')).toBe(true)
    expect(follows('{{paymentsUrl}}/charge', 'https://pay.staging.example.com/charge')).toBe(true)
    expect(follows('https://{{tenant}}.example.com/orders', 'https://acme.example.com/orders')).toBe(true)
  })

  it('refuses a host written out, or filled in by a shared value', () => {
    expect(follows('https://dev.example.com/orders', 'https://dev.example.com/orders')).toBe(false)
    expect(follows('https://dev.example.com:{{port}}/orders', 'https://dev.example.com:8443/orders')).toBe(false)
    expect(follows('https://{{shared}}.example.com', 'https://x.example.com')).toBe(false)
    expect(follows('http://staging.example.com/orders', 'http://staging.example.com/orders')).toBe(false)
  })
})
