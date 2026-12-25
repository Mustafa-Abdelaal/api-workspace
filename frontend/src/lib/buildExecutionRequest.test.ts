import { describe, expect, it } from 'vitest'
import { buildExecutionRequest } from './buildExecutionRequest'
import type { ProjectDefaultHeader } from '@/types/project'

function defaultHeader(overrides: Partial<ProjectDefaultHeader> = {}): ProjectDefaultHeader {
  return {
    id: 'ph-1',
    project_id: 'proj-1',
    key: 'X-Default',
    value: 'default-value',
    order: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

describe('buildExecutionRequest — headers/body/url basics', () => {
  it('interpolates the url, explicit headers, and body against scopes', () => {
    const { request } = buildExecutionRequest({
      method: 'POST',
      url: '/users/{{userId}}',
      rawBody: '{"name":"{{name}}"}',
      explicitHeaders: [{ key: 'X-Custom', value: '{{name}}' }],
      scopes: [{ userId: '42', name: 'Ada' }],
      projectDefaultHeaders: [],
      baseUrl: 'https://api.example.com',
    })

    expect(request.url).toBe('https://api.example.com/users/42')
    expect(request.headers['X-Custom']).toBe('Ada')
    expect(request.body).toBe('{"name":"Ada"}')
  })

  it('sets Content-Type: application/json only when a body is present', () => {
    const withBody = buildExecutionRequest({
      method: 'POST',
      url: '/x',
      rawBody: '{"a":1}',
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(withBody.request.headers['Content-Type']).toBe('application/json')

    const withoutBody = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(withoutBody.request.headers['Content-Type']).toBeUndefined()
  })

  it('does not combine with the base URL when the url already has a scheme', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: 'http://localhost:9999/ping',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: 'https://api.example.com',
    })
    expect(request.url).toBe('http://localhost:9999/ping')
  })
})

describe('buildExecutionRequest — auth vs. explicit/project-default headers (F-A4)', () => {
  it('injects auth when no explicit Authorization header is present', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'abc' },
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(request.headers.Authorization).toBe('Bearer abc')
  })

  it('an explicit Authorization header suppresses auth injection entirely', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [{ key: 'Authorization', value: 'Bearer explicit' }],
      scopes: [],
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'abc' },
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(request.headers.Authorization).toBe('Bearer explicit')
  })

  it('a project default header sharing the auth-derived key never overwrites auth, case-insensitively', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      authType: 'bearer',
      authConfig: { type: 'bearer', token: 'endpoint-token' },
      projectDefaultHeaders: [defaultHeader({ key: 'authorization', value: 'Basic project-default' })],
      baseUrl: '',
    })
    expect(request.headers.Authorization).toBe('Bearer endpoint-token')
    // Only one key ever survives — no second, differently-cased `authorization` entry
    // that a `Headers` merge would later comma-join with the winner on the wire (F-H1).
    expect(Object.keys(request.headers).filter((k) => k.toLowerCase() === 'authorization')).toHaveLength(1)
  })
})

describe('buildExecutionRequest — header precedence and case-safe de-duplication (F-H1)', () => {
  it('a differently-cased explicit header overrides the Content-Type default instead of merging', () => {
    const { request } = buildExecutionRequest({
      method: 'POST',
      url: '/x',
      rawBody: '{"a":1}',
      explicitHeaders: [{ key: 'content-type', value: 'application/xml' }],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(request.headers['content-type']).toBe('application/xml')
    expect(Object.keys(request.headers).filter((k) => k.toLowerCase() === 'content-type')).toHaveLength(1)
  })

  it('an explicit header wins over a project default sharing its key, case-insensitively', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [{ key: 'X-Tenant-Id', value: 'explicit-value' }],
      scopes: [],
      projectDefaultHeaders: [defaultHeader({ key: 'x-tenant-id', value: 'default-value' })],
      baseUrl: '',
    })
    expect(request.headers['X-Tenant-Id']).toBe('explicit-value')
    expect(Object.keys(request.headers).filter((k) => k.toLowerCase() === 'x-tenant-id')).toHaveLength(1)
  })

  it('applies a non-colliding project default header, interpolated against scopes', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ tenant: 'acme' }],
      projectDefaultHeaders: [defaultHeader({ key: 'X-Tenant-Id', value: '{{tenant}}' })],
      baseUrl: '',
    })
    expect(request.headers['X-Tenant-Id']).toBe('acme')
  })

  it('skips a project default header whose id is in disabledProjectHeaderIds', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [defaultHeader({ id: 'ph-disabled' })],
      disabledProjectHeaderIds: ['ph-disabled'],
      baseUrl: '',
    })
    expect(request.headers['X-Default']).toBeUndefined()
  })

  it('dedupes project default headers sharing a normalized key, keeping the first', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/x',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [
        defaultHeader({ id: 'first', key: 'X-Dup', value: 'first-value' }),
        defaultHeader({ id: 'second', key: 'x-dup', value: 'second-value' }),
      ],
      baseUrl: '',
    })
    expect(request.headers['X-Dup']).toBe('first-value')
  })
})

describe('buildExecutionRequest — unresolved key collection', () => {
  it('collects unresolved {{key}} markers from headers, body, and url', () => {
    const { unresolvedKeys } = buildExecutionRequest({
      method: 'POST',
      url: '/users/{{userId}}',
      rawBody: '{"token":"{{authToken}}"}',
      explicitHeaders: [{ key: 'X-Trace', value: '{{traceId}}' }],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(unresolvedKeys.sort()).toEqual(['authToken', 'traceId', 'userId'])
  })

  it('collects a bare single-brace path param distinctly from a {{var}} entry', () => {
    const { unresolvedKeys } = buildExecutionRequest({
      method: 'GET',
      url: '/users/{id}',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(unresolvedKeys).toEqual(['{id}'])
  })

  it('returns no unresolved keys once every scope entry is satisfied', () => {
    const { unresolvedKeys } = buildExecutionRequest({
      method: 'GET',
      url: '/users/{{userId}}',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ userId: '42' }],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(unresolvedKeys).toEqual([])
  })
})

describe('buildExecutionRequest — empty key collection (UX-variable-empty-resolves-green)', () => {
  it('reports defined-but-empty keys in the url, base URL, headers and body, using the winning scope', () => {
    const { emptyKeys, unresolvedKeys, request } = buildExecutionRequest({
      method: 'POST',
      url: '/api/{{apiVersion}}/books?limit={{pageSize}}',
      rawBody: '{"tag":"{{tag}}","shelf":"{{shelf}}"}',
      explicitHeaders: [{ key: 'X-Trace', value: '{{traceId}}' }],
      // `shelf` is empty at project scope but set higher up, so it isn't empty.
      scopes: [{ shelf: 'A1' }, { apiVersion: '', pageSize: '', tag: '', traceId: '', shelf: '', region: '' }],
      projectDefaultHeaders: [],
      baseUrl: 'https://{{region}}.example.com',
    })
    expect(emptyKeys.sort()).toEqual(['apiVersion', 'pageSize', 'region', 'tag', 'traceId'])
    expect(unresolvedKeys).toEqual([])
    expect(request.url).toBe('https://.example.com/api//books?limit=')
  })

  it('ignores the Base URL when the url is absolute, or when a baseUrl variable replaces it', () => {
    const absolute = buildExecutionRequest({
      method: 'GET',
      url: 'https://api.example.com/books',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ region: '' }],
      projectDefaultHeaders: [],
      baseUrl: 'https://{{region}}.example.com',
    })
    expect(absolute.emptyKeys).toEqual([])
    const replaced = buildExecutionRequest({
      method: 'GET',
      url: '/books',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ baseUrl: 'https://global.example.com', region: '' }],
      projectDefaultHeaders: [],
      baseUrl: 'https://{{region}}.example.com',
    })
    expect(replaced.emptyKeys).toEqual([])
    expect(replaced.request.url).toBe('https://global.example.com/books')
  })

  it('ignores the base URL while it is toggled off, and an unresolved key is not empty', () => {
    const { emptyKeys, unresolvedKeys } = buildExecutionRequest({
      method: 'GET',
      url: 'https://api.example.com/{{missing}}',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ region: '' }],
      projectDefaultHeaders: [],
      baseUrl: 'https://{{region}}.example.com',
      baseUrlDisabled: true,
    })
    expect(emptyKeys).toEqual([])
    expect(unresolvedKeys).toEqual(['missing'])
  })

  it('never reports a built-in name as empty, though an empty variable of that name is saved', () => {
    const { emptyKeys, request } = buildExecutionRequest({
      method: 'GET',
      url: 'https://api.example.com/{{$guid}}',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ $guid: '' }],
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(emptyKeys).toEqual([])
    expect(request.url).not.toContain('guid')
  })
})

describe('buildExecutionRequest — baseUrlDisabled (Base URL toggle)', () => {
  it('sends the url exactly as typed, ignoring baseUrl, when baseUrlDisabled is true', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/v1/users',
      rawBody: null,
      explicitHeaders: [],
      scopes: [],
      projectDefaultHeaders: [],
      baseUrl: 'https://api.example.com',
      baseUrlDisabled: true,
    })
    expect(request.url).toBe('/v1/users')
  })

  it('also ignores a `baseUrl` variable in scopes when baseUrlDisabled is true', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/v1/users',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ baseUrl: 'https://env-override.example.com' }],
      projectDefaultHeaders: [],
      baseUrl: '',
      baseUrlDisabled: true,
    })
    expect(request.url).toBe('/v1/users')
  })

  it('still applies extraQueryParams and a query-location api_key when baseUrlDisabled is true', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/search',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ apiKey: 'key-abc' }],
      authType: 'api_key',
      authConfig: { type: 'api_key', keyLocation: 'query', keyVariable: 'apiKey', keyParamName: 'api_key' },
      projectDefaultHeaders: [],
      baseUrl: 'https://api.example.com',
      baseUrlDisabled: true,
      extraQueryParams: { q: 'widgets' },
    })
    expect(request.url).toBe('/search?q=widgets&api_key=key-abc')
  })
})

describe('buildExecutionRequest — query params', () => {
  it('appends extraQueryParams and a query-location api_key after them', () => {
    const { request } = buildExecutionRequest({
      method: 'GET',
      url: '/search',
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ apiKey: 'key-abc' }],
      authType: 'api_key',
      authConfig: { type: 'api_key', keyLocation: 'query', keyVariable: 'apiKey', keyParamName: 'api_key' },
      projectDefaultHeaders: [],
      baseUrl: 'https://api.example.com',
      extraQueryParams: { q: 'widgets' },
    })
    expect(request.url).toBe('https://api.example.com/search?q=widgets&api_key=key-abc')
    expect(request.headers['X-API-Key']).toBeUndefined()
  })
})

describe('buildExecutionRequest — URL secret values', () => {
  it('collects the Secret variables of the URL text, a path parameter and the Base URL, and nothing else', () => {
    const { urlSecretValues, urlVariableValues } = buildExecutionRequest({
      method: 'GET',
      url: '/users/:owner?t={{authToken}}&page={{page}}',
      pathParams: { owner: '{{userSecret}}' },
      rawBody: null,
      explicitHeaders: [],
      scopes: [{ authToken: 'url-token-value-2', userSecret: 'path-secret-value-3', page: '2', hostSecret: 'host-secret-value-4' }],
      authType: 'none',
      authConfig: null,
      projectDefaultHeaders: [],
      baseUrl: 'https://{{hostSecret}}.example.com',
    })
    expect([...urlSecretValues].sort()).toEqual(['host-secret-value-4', 'path-secret-value-3', 'url-token-value-2'])
    // Every variable the address used is kept by name, so one switched to Secret later can be masked.
    expect(urlVariableValues).toEqual({ authToken: 'url-token-value-2', page: '2', userSecret: 'path-secret-value-3', hostSecret: 'host-secret-value-4' })
  })

  it('collects the headers\' Secret variables and what the headers and body used, for the bug report', () => {
    const { headerSecretValues, headerBodyVariableValues } = buildExecutionRequest({
      method: 'POST',
      url: 'https://api.example.com/a',
      rawBody: '{"n":"{{name}}"}',
      explicitHeaders: [{ key: 'X-Tenant', value: '{{tenantSecret}}' }],
      scopes: [{ tenantSecret: 'tenant-value-1', name: 'Ada' }],
      authType: 'none',
      authConfig: null,
      projectDefaultHeaders: [],
      baseUrl: '',
    })
    expect(headerSecretValues).toEqual(['tenant-value-1'])
    expect(headerBodyVariableValues).toEqual({ tenantSecret: 'tenant-value-1', name: 'Ada' })
  })
})

describe('buildExecutionRequest — :name path params', () => {
  const base = {
    method: 'GET',
    rawBody: null,
    explicitHeaders: [],
    projectDefaultHeaders: [],
    baseUrl: 'https://api.example.com',
  }

  it('substitutes a :name segment with its value, interpolating a {{variable}} value', () => {
    const { request, unresolvedKeys } = buildExecutionRequest({
      ...base,
      url: '/cart/:cart/items',
      pathParams: { cart: '{{cartId}}' },
      scopes: [{ cartId: 'c-9' }],
    })

    expect(request.url).toBe('https://api.example.com/cart/c-9/items')
    expect(unresolvedKeys).toEqual([])
  })

  it('reports a :name with an empty value as unresolved instead of sending it literally', () => {
    const { unresolvedKeys } = buildExecutionRequest({
      ...base,
      url: '/cart/:cart/items',
      pathParams: { cart: '' },
      scopes: [],
    })

    expect(unresolvedKeys).toEqual([':cart'])
  })

  it('reports a :name as unresolved when no path params are provided at all', () => {
    const { unresolvedKeys } = buildExecutionRequest({ ...base, url: '/cart/:cart/items', scopes: [] })

    expect(unresolvedKeys).toEqual([':cart'])
  })

  it('reports the {{variable}} a path param value references when that variable is unresolved', () => {
    const { unresolvedKeys } = buildExecutionRequest({
      ...base,
      url: '/cart/:cart/items',
      pathParams: { cart: '{{cartId}}' },
      scopes: [],
    })

    expect(unresolvedKeys).toEqual(['cartId'])
  })

  it('leaves a port and a colon in the query string untouched', () => {
    const { request, unresolvedKeys } = buildExecutionRequest({
      ...base,
      url: 'https://api.example.com:8080/items?at=10:30',
      scopes: [],
    })

    expect(request.url).toBe('https://api.example.com:8080/items?at=10:30')
    expect(unresolvedKeys).toEqual([])
  })
})
