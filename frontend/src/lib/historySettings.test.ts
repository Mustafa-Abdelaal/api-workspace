import { describe, expect, it } from 'vitest'
import {
  describeAuthSource,
  describeCurrentSettings,
  describeCurrentSettingsOffer,
  describeSettingsAdded,
  hostnameOf,
  pausedFieldsReplacedBy,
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

describe('describeSettingsAdded', () => {
  it('names only what is really added', () => {
    expect(describeSettingsAdded('your Seller login', true)).toBe("It goes with your Seller login's authentication and the project's default headers.")
    expect(describeSettingsAdded('your login', false)).toBe("It goes with your login's authentication.")
    expect(describeSettingsAdded("the endpoint's own authentication", false)).toBe("It goes with the endpoint's own authentication.")
    expect(describeSettingsAdded(null, true)).toBe("It goes with the project's default headers.")
  })

  it('says nothing is added when nothing is', () => {
    expect(describeSettingsAdded(null, false)).toBe('Nothing is added from your settings.')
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

  it('keeps the paused fields the current settings would replace, by header name (any case) and query name', () => {
    const fields = [
      { name: 'authorization', location: 'headers' as const },
      { name: 'X-Client', location: 'headers' as const },
      { name: 'api_key', location: 'params' as const },
      { name: 'password', location: 'body' as const },
    ]
    expect(pausedFieldsReplacedBy(fields, { headerNames: ['Authorization'], queryNames: ['api_key'] }).map((f) => f.name)).toEqual(['authorization', 'api_key'])
    expect(pausedFieldsReplacedBy(fields, { headerNames: [], queryNames: [] })).toEqual([])
  })

  it('words the offer from what the current settings add', () => {
    expect(describeCurrentSettingsOffer('your Seller login', true, false)).toBe("Or send it with your current settings, which add your Seller login's authentication instead.")
    expect(describeCurrentSettingsOffer("the endpoint's own authentication", true, true)).toBe("Or send it with your current settings, which add the endpoint's own authentication and the project's default headers instead.")
    expect(describeCurrentSettingsOffer(null, true, false)).toBe('Or send it with your current settings, which add authentication instead.')
    expect(describeCurrentSettingsOffer(null, false, true)).toBe("Or send it with your current settings, which add the project's default headers instead.")
  })
})
