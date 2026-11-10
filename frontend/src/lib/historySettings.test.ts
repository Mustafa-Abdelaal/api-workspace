import { describe, expect, it } from 'vitest'
import {
  describeAuthSource,
  describeCurrentSettings,
  defaultHistoryAuthMode,
  hostnameOf,
  originKeyOf,
  ownTokenAuth,
  recordingHoldsHiddenCredential,
  queryNamesOf,
  replacedHiddenHeaders,
  swapAddress,
  withoutOrigin,
  withoutReplacedQuery,
  type CurrentSettingsInput,
} from './historySettings'
import type { RequestHeader } from '@/types/request'

const row = (key: string, value: string, enabled = true): RequestHeader => ({ id: `${key}-${value}`, key, value, enabled })

describe('withoutOrigin / hostnameOf', () => {
  it('keeps the path, query and hash and drops the scheme and host', () => {
    expect(withoutOrigin('https://staging.example.com/api/users?page=2#top')).toBe('/api/users?page=2#top')
    expect(withoutOrigin('https://staging.example.com')).toBe('/')
    expect(withoutOrigin('http://localhost:8000?x=1')).toBe('/?x=1')
  })

  it('has no origin to drop in a path or an address that starts with a variable', () => {
    expect(withoutOrigin('/api/users')).toBeNull()
    expect(withoutOrigin('{{baseUrl}}/users')).toBeNull()
  })

  it('reads the host name alone, in lower case, without port', () => {
    expect(hostnameOf('https://API.Example.com:8443/x')).toBe('api.example.com')
    expect(hostnameOf('/api/users')).toBeNull()
  })
})

describe('swapAddress', () => {
  const hosts = ['staging.example.com', 'example.com']

  it('hands the path of an environment address to the Base URL', () => {
    expect(swapAddress('https://staging.example.com/api/users?page=2', { environmentHosts: hosts, hostsSettled: true, baseResolves: true }))
      .toEqual({ url: '/api/users?page=2', note: null })
  })

  it('keeps a host no environment owns, and says so once the environments are known', () => {
    expect(swapAddress('https://other.test/api', { environmentHosts: hosts, hostsSettled: true, baseResolves: true }))
      .toEqual({ url: 'https://other.test/api', note: 'not-an-environment' })
  })

  it('decides nothing while the environments are still loading', () => {
    expect(swapAddress('https://other.test/api', { environmentHosts: [], hostsSettled: false, baseResolves: false }))
      .toEqual({ url: 'https://other.test/api', note: null })
  })

  it('keeps an environment address when the selected environment has no address to swap in', () => {
    expect(swapAddress('https://staging.example.com/api', { environmentHosts: hosts, hostsSettled: true, baseResolves: false }))
      .toEqual({ url: 'https://staging.example.com/api', note: 'no-current-address' })
  })

  it('leaves a typed path or a variable address alone', () => {
    expect(swapAddress('/api/users', { environmentHosts: hosts, hostsSettled: true, baseResolves: true })).toEqual({ url: '/api/users', note: null })
    expect(swapAddress('{{host}}/api', { environmentHosts: hosts, hostsSettled: true, baseResolves: true })).toEqual({ url: '{{host}}/api', note: null })
  })
})

describe('replacedHiddenHeaders', () => {
  it('picks the enabled hidden rows named like something the settings send, ignoring case', () => {
    const rows = [row('authorization', '[redacted]'), row('X-Tenant', '[redacted]'), row('X-Trace', '[redacted]'), row('X-Off', '[redacted]', false), row('Authorization-Extra', 'real')]
    expect(replacedHiddenHeaders(rows, ['Authorization', 'x-tenant', 'X-Off']).map((r) => r.key)).toEqual(['authorization', 'X-Tenant'])
  })

  it('leaves a header whose value the user typed over the placeholder', () => {
    expect(replacedHiddenHeaders([row('Authorization', 'Bearer typed')], ['Authorization'])).toEqual([])
  })
})

describe('withoutReplacedQuery', () => {
  it('drops a hidden parameter the login sends itself and keeps the rest', () => {
    expect(withoutReplacedQuery('https://a.test/x?api_key=[redacted]&page=2#h', ['api_key'])).toEqual({ url: 'https://a.test/x?page=2#h', removed: ['api_key'] })
    expect(withoutReplacedQuery('https://a.test/x?api_key=[redacted]', ['api_key'])).toEqual({ url: 'https://a.test/x', removed: ['api_key'] })
  })

  it('keeps a parameter the user typed a real value into, and one the login does not send', () => {
    expect(withoutReplacedQuery('https://a.test/x?api_key=typed&token=[redacted]', ['api_key']).removed).toEqual([])
  })
})

describe('describeAuthSource', () => {
  it('names the login, never a token', () => {
    expect(describeAuthSource('inherit', { authType: 'bearer', login: { name: 'Seller' } })).toBe('your Seller login')
    expect(describeAuthSource('inherit', { authType: 'bearer', login: null })).toBe('your login')
  })

  it('has nothing to name when no authentication is added', () => {
    expect(describeAuthSource('none', { authType: 'bearer', login: { name: 'Seller' } })).toBeNull()
    expect(describeAuthSource('inherit', { authType: 'none', login: { name: 'Seller' } })).toBeNull()
    expect(describeAuthSource(undefined, { authType: 'bearer', login: null })).toBeNull()
  })

  it("names the endpoint's own authentication when it sets one", () => {
    expect(describeAuthSource('bearer', { authType: 'none', login: null })).toBe("the endpoint's own authentication")
  })
})

describe('describeCurrentSettings', () => {
  const base: CurrentSettingsInput = {
    recordedUrl: 'https://staging.example.com/api/users?secret=abc',
    currentUrl: 'https://example.com/api/users?secret=abc',
    recordedEnvironment: 'Staging',
    currentEnvironment: 'Production',
    addressNote: null,
    authSource: 'your Seller login',
    authHeaderNames: ['Authorization'],
    authQueryNames: [],
    defaultHeaderNames: ['X-Tenant'],
    replacedHeaderNames: ['Authorization'],
    replacedQueryNames: [],
    recordedHeaderNames: ['Authorization', 'X-Trace'],
    currentHeaderNames: ['Authorization', 'X-Trace', 'X-Tenant'],
    recordedQueryNames: ['secret'],
    currentQueryNames: ['secret'],
  }

  it('says each swap in plain words and prints no query string', () => {
    expect(describeCurrentSettings(base)).toEqual([
      'Address: changed from https://staging.example.com/api/users (Staging) to https://example.com/api/users (Production)',
      'Authorization: hidden in History; now sent with your Seller login',
      "Header X-Tenant: added from your project's default headers",
    ])
  })

  it('names an auth header the recording never had', () => {
    const lines = describeCurrentSettings({ ...base, recordedHeaderNames: ['X-Trace'], replacedHeaderNames: [] })
    expect(lines).toContain('Authorization: now sent with your Seller login')
  })

  it('names a hidden default header the project default replaces, without its value', () => {
    const lines = describeCurrentSettings({ ...base, replacedHeaderNames: ['X-Tenant'], recordedHeaderNames: ['X-Tenant'], authHeaderNames: [] })
    expect(lines).toContain("Header X-Tenant: hidden in History; now sent from your project's default headers")
  })

  it('says a recorded address that is not an environment is kept, and an unavailable current address', () => {
    expect(describeCurrentSettings({ ...base, currentUrl: base.recordedUrl, addressNote: 'not-an-environment', replacedHeaderNames: [], currentHeaderNames: base.recordedHeaderNames })[0])
      .toBe("Address: your recorded address isn't one of your environments, so it is kept")
    expect(describeCurrentSettings({ ...base, currentUrl: base.recordedUrl, addressNote: 'no-current-address', replacedHeaderNames: [], currentHeaderNames: base.recordedHeaderNames })[0])
      .toBe('Address: the selected environment has no address to swap in, so the recorded address is kept')
  })

  it('names a login API key parameter, hidden or new', () => {
    const query = { ...base, authHeaderNames: [], replacedHeaderNames: [], currentHeaderNames: base.recordedHeaderNames, authQueryNames: ['api_key'], currentQueryNames: ['secret', 'api_key'] }
    expect(describeCurrentSettings(query)).toContain('Parameter api_key: now sent with your Seller login')
    expect(describeCurrentSettings({ ...query, recordedQueryNames: ['secret', 'api_key'], replacedQueryNames: ['api_key'] }))
      .toContain('Parameter api_key: hidden in History; now sent with your Seller login')
  })

  it('has no lines when nothing was swapped', () => {
    expect(describeCurrentSettings({ ...base, currentUrl: base.recordedUrl, replacedHeaderNames: [], currentHeaderNames: base.recordedHeaderNames })).toEqual([])
  })

  it('reads query parameter names', () => {
    expect(queryNamesOf('https://a.test/x?a=1&b&c=%20#h')).toEqual(['a', 'b', 'c'])
    expect(queryNamesOf('https://a.test/x')).toEqual([])
  })

  it('knows a recording holds a hidden credential in a header or a query parameter', () => {
    expect(recordingHoldsHiddenCredential({ url: 'https://a.test/x', headers: { Authorization: '[redacted]' } })).toBe(true)
    expect(recordingHoldsHiddenCredential({ url: 'https://a.test/x?api_key=[redacted]&page=2', headers: {} })).toBe(true)
    expect(recordingHoldsHiddenCredential({ url: 'https://a.test/x?page=2', headers: { Accept: 'application/json' } })).toBe(false)
  })

  it('defaults to the current login for a hidden credential, to a token of their own without a login, and to nothing otherwise', () => {
    expect(defaultHistoryAuthMode({ hiddenCredential: true, loginAvailable: true })).toBe('login')
    expect(defaultHistoryAuthMode({ hiddenCredential: true, loginAvailable: false })).toBe('own')
    expect(defaultHistoryAuthMode({ hiddenCredential: false, loginAvailable: true })).toBe('none')
    expect(defaultHistoryAuthMode({ hiddenCredential: false, loginAvailable: false })).toBe('none')
  })

  it('reads scheme, host and effective port, so another port or another scheme is another server', () => {
    expect(originKeyOf('https://Staging.Example.com/v1')).toBe('https://staging.example.com:443')
    expect(originKeyOf('https://staging.example.com:443/v1')).toBe('https://staging.example.com:443')
    expect(originKeyOf('http://staging.example.com/v1')).toBe('http://staging.example.com:80')
    expect(originKeyOf('http://staging.example.com/v1')).not.toBe(originKeyOf('https://staging.example.com/v1'))
    expect(originKeyOf('https://staging.example.com:8443/v1')).toBe('https://staging.example.com:8443')
    expect(originKeyOf('/v1/users')).toBeNull()
    expect(originKeyOf('{{origin}}/v1')).toBeNull()
    expect(originKeyOf('ftp://a.test/x')).toBeNull()
  })

  it('keeps an own token to the token types: Inherit and No Auth send nothing', () => {
    expect(ownTokenAuth('bearer', { type: 'bearer', token: 'x' })).toEqual({ authType: 'bearer', authConfig: { type: 'bearer', token: 'x' } })
    // OAuth 2.0 counts only with a token variable of its own: without one it reads the project login's default variable.
    expect(ownTokenAuth('oauth2', { type: 'oauth2' })).toEqual({ authType: 'none', authConfig: null })
    expect(ownTokenAuth('oauth2', { type: 'oauth2', token_variable: '{{oauth2_access_token}}' }).authType).toBe('none')
    expect(ownTokenAuth('oauth2', { type: 'oauth2', token_variable: ' ' }).authType).toBe('none')
    expect(ownTokenAuth('oauth2', { type: 'oauth2', token_variable: '{{my_tab_token}}' }).authType).toBe('oauth2')
    // An empty form sends nothing, and so replaces nothing the recording hid.
    expect(ownTokenAuth('bearer', { type: 'bearer' })).toEqual({ authType: 'none', authConfig: null })
    expect(ownTokenAuth('basic', { type: 'basic', username: ' ' }).authType).toBe('none')
    expect(ownTokenAuth('basic', { type: 'basic', password: 'p' }).authType).toBe('basic')
    expect(ownTokenAuth('api_key', { type: 'api_key', keyVariable: '{{key}}' }).authType).toBe('api_key')
    expect(ownTokenAuth('inherit', { type: 'bearer' })).toEqual({ authType: 'none', authConfig: null })
    expect(ownTokenAuth('none', null)).toEqual({ authType: 'none', authConfig: null })
    expect(ownTokenAuth(undefined, null)).toEqual({ authType: 'none', authConfig: null })
  })
})
