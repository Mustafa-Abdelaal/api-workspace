import { describe, expect, it } from 'vitest'
import { buildExampleDraftSeed, exampleTabId } from './exampleDraftSeed'
import type { DraftSeedDefaults } from './store'
import type { EndpointExample } from '@/types/example'

const endpointSeed: DraftSeedDefaults = {
  method: 'POST',
  url: '/users/:id?verbose=1',
  headers: [{ id: 'h1', key: 'X-Endpoint', value: 'yes', enabled: true }],
  queryParams: [{ key: 'verbose', value: '1', enabled: true }],
  pathParams: { id: '42' },
  authType: 'inherit',
  body: '{"from":"endpoint"}',
  bodyMode: 'raw',
  updatedAt: '2026-09-01T00:00:00Z',
}

function makeExample(overrides: Partial<EndpointExample> = {}): EndpointExample {
  return {
    id: '01EXAMPLE',
    endpoint_id: '01ENDPOINT',
    name: 'Happy Path',
    request_method: null,
    request_url: null,
    request_headers: null,
    request_query_params: null,
    request_body: null,
    response_status_code: 200,
    response_body: null,
    response_headers: null,
    response_body_text: null,
    contract_snapshot: null,
    generated: false,
    order: 0,
    created_at: '2026-09-01T00:00:00Z',
    updated_at: '2026-09-01T00:00:00Z',
    ...overrides,
  }
}

describe('exampleTabId', () => {
  it('namespaces the example id so it never collides with an endpoint tab id', () => {
    expect(exampleTabId('01EXAMPLE')).toBe('example:01EXAMPLE')
  })
})

describe('buildExampleDraftSeed', () => {
  it("keeps the endpoint's path, path params, auth and body mode when the example has no URL", () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample())
    expect(seed.url.split('?')[0]).toBe('/users/:id')
    expect(seed.pathParams).toEqual({ id: '42' })
    expect(seed.authType).toBe('inherit')
    expect(seed.bodyMode).toBe('raw')
  })

  describe('path params from the captured request_url', () => {
    const cartSeed: DraftSeedDefaults = { ...endpointSeed, url: '/carts/:cart/items/:item', pathParams: { cart: 'c-endpoint', item: 'i-endpoint' } }
    const pathParamsFor = (request_url: string, seed = cartSeed) => buildExampleDraftSeed(seed, makeExample({ request_url })).pathParams

    it('fills each :name from the matching segment of an absolute URL behind a Base URL path', () => {
      expect(pathParamsFor('https://api.test/api/carts/77/items/9?x=1#top')).toEqual({ cart: '77', item: '9' })
    })

    it('reads a {{base_url}} template URL (Postman import) and keeps the path itself unchanged', () => {
      const seed = buildExampleDraftSeed(cartSeed, makeExample({ request_url: '{{base_url}}/carts/77/items/9' }))
      expect(seed.pathParams).toEqual({ cart: '77', item: '9' })
      expect(seed.url).toBe('/carts/:cart/items/:item?verbose=1')
    })

    it("keeps the endpoint's value for a captured {{variable}}, [redacted] or unresolved :name segment", () => {
      expect(pathParamsFor('https://h/carts/{{cart_id}}/items/9')).toEqual({ cart: 'c-endpoint', item: '9' })
      expect(pathParamsFor('https://h/carts/[redacted]/items/9')).toEqual({ cart: 'c-endpoint', item: '9' })
      expect(pathParamsFor('{{base_url}}/carts/:cart/items/9')).toEqual({ cart: 'c-endpoint', item: '9' })
    })

    it('lets a whole-segment {{base_url}} in the endpoint path stand for a host with no path', () => {
      const imported = { ...endpointSeed, url: '{{base_url}}/users/:id' }
      expect(pathParamsFor('https://host/users/7', imported)).toEqual({ id: '7' })
    })

    it("keeps every endpoint value when the URL doesn't match the path", () => {
      expect(pathParamsFor('https://h/orders/77/items/9')).toEqual({ cart: 'c-endpoint', item: 'i-endpoint' })
      expect(pathParamsFor('https://h/items/9')).toEqual({ cart: 'c-endpoint', item: 'i-endpoint' })
    })

    it('lets a {{variable}} in an endpoint path segment match any text there', () => {
      const versioned = { ...cartSeed, url: '/{{version}}/carts/:cart/items/:item' }
      expect(pathParamsFor('https://h/v2/carts/77/items/9', versioned)).toEqual({ cart: '77', item: '9' })
      const imported = { ...cartSeed, url: '{{baseUrl}}api/carts/:cart/items/:item' }
      expect(pathParamsFor('https://h/api/carts/77/items/9', imported)).toEqual({ cart: '77', item: '9' })
      expect(pathParamsFor('https://h/apx/carts/77/items/9', imported)).toEqual({ cart: 'c-endpoint', item: 'i-endpoint' })
    })

    it('never adds a path-param row the endpoint path does not have', () => {
      expect(buildExampleDraftSeed(endpointSeed, makeExample({ request_url: 'https://h/users/7' })).pathParams).toEqual({ id: '7' })
      const plain = { ...endpointSeed, url: '/users', pathParams: {} }
      expect(buildExampleDraftSeed(plain, makeExample({ request_url: 'https://h/users' })).pathParams).toEqual({})
    })

    it('treats a key named like an Object prototype member as a plain key', () => {
      const seed = { ...endpointSeed, url: '/things/:constructor', pathParams: { constructor: 'endpoint' } }
      expect(pathParamsFor('https://h/things/abc', seed)).toEqual({ constructor: 'abc' })
      expect(pathParamsFor('https://h/other/abc', seed)).toEqual({ constructor: 'endpoint' })
    })
  })

  it("versions the draft by the example's updated_at, not the endpoint's", () => {
    expect(buildExampleDraftSeed(endpointSeed, makeExample({ updated_at: '2026-09-20T10:00:00Z' })).updatedAt).toBe('2026-09-20T10:00:00Z')
  })

  it("uses the example's method, headers and body", () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({
      request_method: 'put',
      request_headers: { Accept: 'application/json' },
      request_body: { name: 'Ada' },
    }))
    expect(seed.method).toBe('PUT')
    expect(seed.headers?.map((h) => [h.key, h.value, h.enabled])).toEqual([['Accept', 'application/json', true]])
    expect(seed.body).toBe('{\n  "name": "Ada"\n}')
  })

  it("falls back to the endpoint's method and headers when the example has none, and sends no body", () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({ request_method: 'TRACE' }))
    expect(seed.method).toBe('POST')
    expect(seed.headers).toEqual(endpointSeed.headers)
    expect(seed.body).toBe('')
  })

  it('drops an Authorization header that History redacted when the auth adds it, leaving auth to the endpoint config', () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({
      request_headers: { Authorization: '[redacted]', Accept: 'application/json' },
    }), ['authorization'])
    expect(seed.headers?.map((h) => h.key)).toEqual(['Accept'])
  })

  it("takes the endpoint's own row back for a masked Cookie or credential-named header (UX-request-header-masking-gap)", () => {
    const seed = buildExampleDraftSeed(
      { ...endpointSeed, headers: [{ id: 'c1', key: 'cookie', value: 'sid={{sid}}', enabled: true }, { id: 'c2', key: 'X-Session-Key', value: '{{sessionKey}}', enabled: false }] },
      makeExample({ request_headers: { Cookie: '[redacted]', 'X-Session-Key': '[redacted]', Accept: 'application/json' } }),
    )
    // The disabled endpoint row is no source; it keeps the placeholder.
    expect(seed.headers?.map((h) => [h.key, h.value])).toEqual([
      ['cookie', 'sid={{sid}}'],
      ['X-Session-Key', '[redacted]'],
      ['Accept', 'application/json'],
    ])
  })

  it("does not take a row that itself holds [redacted] from the endpoint", () => {
    const seed = buildExampleDraftSeed(
      { ...endpointSeed, headers: [{ id: 'c1', key: 'Cookie', value: '[redacted]', enabled: true }] },
      makeExample({ request_headers: { Cookie: '[redacted]' } }),
    )
    expect(seed.headers?.map((h) => [h.key, h.value])).toEqual([['Cookie', '[redacted]']])
  })

  it('keeps the [redacted] placeholder for a masked header the endpoint has no row for, so Send names it', () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({
      request_headers: { 'X-Auth-Token': '[redacted]', Authorization: '[redacted]' },
    }), ['Authorization'])
    expect(seed.headers?.map((h) => [h.key, h.value, h.enabled])).toEqual([['X-Auth-Token', '[redacted]', true]])
  })

  it('drops a masked [redacted] credential query param from the example URL', () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({ request_url: 'https://h/users/7?key=[redacted]&page=3' }))
    expect(seed.queryParams).toEqual([{ key: 'page', value: '3', enabled: true }])
  })

  it("uses the example's query params and rebuilds the URL from them", () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({ request_query_params: { page: '2', q: 'x' } }))
    expect(seed.queryParams).toEqual([
      { key: 'page', value: '2', enabled: true },
      { key: 'q', value: 'x', enabled: true },
    ])
    expect(seed.url).toBe('/users/:id?page=2&q=x')
  })

  it("reads query params from the example's URL when it has no separate list (Postman imports)", () => {
    const seed = buildExampleDraftSeed(endpointSeed, makeExample({ request_url: '{{base_url}}/users/7?page=3' }))
    expect(seed.queryParams).toEqual([{ key: 'page', value: '3', enabled: true }])
    expect(seed.url).toBe('/users/:id?page=3')
  })

  it("keeps the endpoint's query params when the example has none", () => {
    expect(buildExampleDraftSeed(endpointSeed, makeExample()).url).toBe('/users/:id?verbose=1')
  })

  it('pins Form mode for a flat all-string example body when the endpoint has never saved a body mode', () => {
    const seed = buildExampleDraftSeed({ ...endpointSeed, bodyMode: undefined }, makeExample({ request_body: { email: 'a@b.com' } }))
    expect(seed.bodyMode).toBe('form')
    expect(seed.body).toBe('{\n  "email": "a@b.com"\n}')
  })

  it('opens a nested example body in Form mode when the endpoint has no body mode', () => {
    const seed = buildExampleDraftSeed({ ...endpointSeed, bodyMode: undefined }, makeExample({ request_body: { items: [{ sku: 'A' }] } }))
    expect(seed.bodyMode).toBe('form')
    expect(seed.body).toBe('{\n  "items": [\n    {\n      "sku": "A"\n    }\n  ]\n}')
  })

  it('opens typed and nested bodies in Form mode, even on a Raw endpoint, and a list in Raw', () => {
    const typed = buildExampleDraftSeed({ ...endpointSeed, bodyMode: 'raw' }, makeExample({ request_body: { qty: 2, active: true } }))
    expect(typed.bodyMode).toBe('form')
    expect(typed.body).toBe('{\n  "qty": 2,\n  "active": true\n}')
    const array = buildExampleDraftSeed({ ...endpointSeed, bodyMode: undefined }, makeExample({ request_body: ['id1', 'id2'] as unknown as Record<string, unknown> }))
    expect(array.bodyMode).toBe('raw')
    expect(array.body).toBe('[\n  "id1",\n  "id2"\n]')
  })

  it("keeps the endpoint's body mode when the example has no body", () => {
    expect(buildExampleDraftSeed({ ...endpointSeed, bodyMode: 'urlencoded' }, makeExample()).bodyMode).toBe('urlencoded')
  })

  it('writes a form example body as JSON for Form mode and as a=b pairs for urlencoded mode', () => {
    const example = makeExample({ request_body: { email: 'c@d.com', note: '' } })
    expect(buildExampleDraftSeed({ ...endpointSeed, bodyMode: 'form' }, example).body).toBe('{\n  "email": "c@d.com",\n  "note": ""\n}')
    expect(buildExampleDraftSeed({ ...endpointSeed, bodyMode: 'urlencoded' }, example).body).toBe('email=c%40d.com&note=')
  })
})

describe('buildExampleDraftSeed — masked body credentials (HIST-MASK-REQ)', () => {
  it("takes a masked field back from the endpoint's saved body, JSON or urlencoded", () => {
    const example = makeExample({ request_body: { email: 'ada@example.com', password: '[redacted]', otp: '[redacted]' } })
    const json = buildExampleDraftSeed({ ...endpointSeed, body: '{"email":"{{email}}","password":"{{password}}"}', bodyMode: 'form' }, example)
    expect(JSON.parse(json.body!)).toEqual({ email: 'ada@example.com', password: '{{password}}', otp: '[redacted]' })
    const form = buildExampleDraftSeed({ ...endpointSeed, body: 'email=x&password=%7B%7Bpassword%7D%7D', bodyMode: 'urlencoded' }, example)
    expect(form.body).toBe('email=ada%40example.com&password=%7B%7Bpassword%7D%7D&otp=%5Bredacted%5D')
  })
})
