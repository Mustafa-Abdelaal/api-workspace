import { describe, it, expect, vi, beforeEach } from 'vitest'
import { buildImportPlan, importCollectionVariables } from './importPostman'
import { executeEnrich, enrichCounts, leftOutRequests, matchPostmanRequests, mergeBody, notBroughtOver, withoutCredentialFields } from './enrichPostman'
import { maskImportedExample } from './maskImportedExample'
import { listEndpoints, updateEndpoint } from '@/features/endpoints/api'
import { createExample, listExamples, updateExample } from '@/features/examples/api'
import type { Endpoint } from '@/types/endpoint'
import type { EndpointExample } from '@/types/example'
import type { EnrichMatch } from '@/lib/enrichPostman'

vi.mock('./importPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./importPostman')>()
  return { ...actual, importCollectionVariables: vi.fn(async () => ({ created: 0, target: null, failedNames: [] })) }
})
vi.mock('@/features/endpoints/api', () => ({
  listEndpoints: vi.fn(),
  updateEndpoint: vi.fn(async () => ({})),
  createEndpoint: vi.fn(),
}))
vi.mock('@/features/examples/api', () => ({
  listExamples: vi.fn(async () => []),
  createExample: vi.fn(async () => ({})),
  updateExample: vi.fn(async () => ({})),
}))

function synced(id: string, method: Endpoint['method'], sourcePath: string, over: Partial<Endpoint> = {}): Endpoint {
  return {
    id,
    project_id: 'p1',
    folder_id: null,
    order: 0,
    resource_id: null,
    response_shape: 'single',
    response_wrapped: true,
    request_schema_id: null,
    method,
    path: sourcePath.replace(/\{\}/g, '{id}'),
    name: `${method} ${sourcePath}`,
    description: null,
    auth_type: 'inherit',
    auth_config: null,
    query_params: null,
    headers: null,
    path_params: null,
    body: null,
    body_mode: null,
    source: { key: `${method} ${sourcePath}`, removed_at: null },
    is_local: false,
    created_at: '',
    updated_at: '',
    ...over,
  }
}

function collection(items: unknown[], variable: Array<{ key: string; value: string }> = []) {
  return { info: { name: 'PMS', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, item: items, variable }
}

function request(name: string, method: string, raw: string, extra: Record<string, unknown> = {}, id?: string) {
  return { ...(id ? { id } : {}), name, request: { method, url: { raw }, ...extra }, response: [] }
}

const SYNCED = [
  synced('e-search', 'GET', '/{}/api/v1/items/search'),
  synced('e-item', 'GET', '/{}/api/v1/items/{}'),
  synced('e-cart', 'GET', '/{}/api/v1/pos/cart/{}/items'),
  synced('e-create', 'POST', '/{}/api/v1/items'),
]

describe('matchPostmanRequests', () => {
  it('pairs a request with the one synced endpoint that fits, right-aligned past a base URL variable and the query', () => {
    const plan = buildImportPlan(collection([
      request('Search', 'GET', '{{url}}/api/v1/items/search?keyword=x'),
      request('Cart items', 'GET', '{{url}}/api/v1/pos/cart/:cartId/items'),
      request('Create', 'POST', 'https://pms.test/api/v1/items'),
    ], [{ key: 'url', value: 'https://pms.test' }]))

    const matches = matchPostmanRequests(plan, SYNCED)

    expect(matches.map((m) => m.kind === 'matched' && m.endpoint.id)).toEqual(['e-search', 'e-cart', 'e-create'])
  })

  it('needs an equal method and never pairs a literal mismatch', () => {
    const plan = buildImportPlan(collection([
      request('Wrong verb', 'DELETE', '{{url}}/api/v1/items/search'),
      request('Other path', 'GET', '{{url}}/api/v1/orders/search'),
    ]))

    expect(matchPostmanRequests(plan, SYNCED).map((m) => m.kind)).toEqual(['unmatched', 'unmatched'])
  })

  it('lets a parameter against a parameter beat a parameter against a word', () => {
    const plan = buildImportPlan(collection([request('Item', 'GET', '{{url}}/api/v1/items/{{itemId}}')]))

    const [match] = matchPostmanRequests(plan, SYNCED)

    expect(match.kind === 'matched' && match.endpoint.id).toBe('e-item')
  })

  it('sends a true tie to a choice instead of guessing', () => {
    const plan = buildImportPlan(collection([request('Thing', 'GET', '{{url}}/things/{{id}}')]))
    const endpoints = [synced('t1', 'GET', '/{}/v1/things/{}'), synced('t2', 'GET', '/{}/v2/things/{}')]

    const [match] = matchPostmanRequests(plan, endpoints)

    expect(match.kind).toBe('ambiguous')
    expect(match.kind === 'ambiguous' && match.candidates.map((c) => c.id).sort()).toEqual(['t1', 't2'])
  })

  it('lets a literal beat a slot when the top score is clearly higher', () => {
    const plan = buildImportPlan(collection([request('Search', 'GET', '{{url}}/api/v1/items/search')]))

    const [match] = matchPostmanRequests(plan, SYNCED)

    expect(match.kind === 'matched' && match.endpoint.id).toBe('e-search')
  })

  it('uses the pairing an earlier import remembered when it still fits, over a better-scoring endpoint', () => {
    const plan = buildImportPlan(collection([request('Item', 'GET', '{{url}}/api/v1/items/{{id}}', {}, 'item-1')]))
    const endpoints = SYNCED.map((e) => (e.id === 'e-search' ? { ...e, postman_item_id: 'item-1' } : e))

    const [match] = matchPostmanRequests(plan, endpoints)

    expect(match).toMatchObject({ kind: 'matched', remembered: true, endpoint: { id: 'e-search' } })
  })

  it('ignores a remembered pairing whose method or path no longer fits', () => {
    const plan = buildImportPlan(collection([request('Search', 'GET', '{{url}}/api/v1/items/search', {}, 'item-1')]))
    const otherMethod = synced('post', 'POST', '/{}/api/v1/items/search', { postman_item_id: 'item-1' })
    const otherPath = synced('moved', 'GET', '/{}/api/v1/reports', { postman_item_id: 'item-1' })

    const [match] = matchPostmanRequests(plan, [otherMethod, otherPath, SYNCED[0]])

    expect(match).toMatchObject({ kind: 'matched', remembered: false, endpoint: { id: 'e-search' } })
  })

  it('matches on url.path when the collection has it, not on a scheme-less raw host', () => {
    const plan = buildImportPlan(collection([
      { name: 'Search', request: { method: 'GET', url: { raw: 'pms.test/api/v1/items/search', host: ['pms', 'test'], path: ['api', 'v1', 'items', 'search'] } } },
    ]))

    expect(plan.endpoints[0].matchPath).toBe('/api/v1/items/search')
    expect(matchPostmanRequests(plan, SYNCED)[0].kind).toBe('matched')
  })

  it('ignores hand-made endpoints and ones the contract dropped', () => {
    const plan = buildImportPlan(collection([request('Search', 'GET', '{{url}}/api/v1/items/search')]))
    const endpoints = [
      synced('manual', 'GET', '/api/v1/items/search', { source: null }),
      synced('gone', 'GET', '/{}/api/v1/items/search', { source: { key: 'GET /{}/api/v1/items/search', removed_at: '2026-10-01' } }),
    ]

    expect(matchPostmanRequests(plan, endpoints).map((m) => m.kind)).toEqual(['unmatched'])
  })

  it('remembers a request by its folder path and name when the export has no item id', () => {
    const plan = buildImportPlan(collection([{ name: 'Items', item: [request('Search', 'GET', '{{url}}/api/v1/items/search')] }]))

    expect(plan.endpoints[0].postmanItemId).toBe('path:Items/Search')
  })
})

describe('mergeBody', () => {
  it('merges a Form-data body by key, and strips credential-named Text rows but no File row', () => {
    const text = (key: string, value: string) => ({ key, type: 'text', value, enabled: true })
    const file = (key: string, file_name: string) => ({ key, type: 'file', file_name, enabled: true })
    const stripped = withoutCredentialFields({ body: JSON.stringify([text('password', 'x'), file('token_file', 't.txt'), text('title', 'new')]), bodyMode: 'multipart' })
    expect(stripped.removed).toBe(1)
    const merged = mergeBody({ body: JSON.stringify([text('title', 'old'), text('mine', 'm')]), body_mode: 'multipart' }, stripped)
    expect(merged).toMatchObject({ body_mode: 'multipart' })
    expect(JSON.parse((merged as { body: string }).body)).toEqual([text('title', 'new'), text('mine', 'm'), file('token_file', 't.txt')])
  })

  it('writes the request body when the endpoint has none', () => {
    expect(mergeBody({ body: null, body_mode: null }, { body: '{\n  "a": "1"\n}', bodyMode: 'form' })).toEqual({ body: '{\n  "a": "1"\n}', body_mode: 'form' })
  })

  it('lets the Postman value win per field and keeps the team fields it lacks', () => {
    const merged = mergeBody(
      { body: '{"name":"old","keep":"mine"}', body_mode: 'raw' },
      { body: '{\n  "name": "new",\n  "added": "x"\n}', bodyMode: 'form' },
    )

    expect(merged).not.toBe('kept')
    // Form first (Rule 14): the merged object opens in Form, not Raw.
    expect(merged).toMatchObject({ body_mode: 'form' })
    expect(JSON.parse((merged as { body: string }).body)).toEqual({ name: 'new', keep: 'mine', added: 'x' })
  })

  it('merges urlencoded fields by key', () => {
    expect(mergeBody({ body: 'a=1&b=2', body_mode: 'urlencoded' }, { body: 'b=3&c=4', bodyMode: 'urlencoded' }))
      .toEqual({ body: 'a=1&b=3&c=4', body_mode: 'urlencoded' })
  })

  it('switches an Urlencoded endpoint to Form-data when the request has file fields', () => {
    const text = (key: string, value: string) => ({ key, type: 'text', value, enabled: true })
    const file = (key: string, file_name: string) => ({ key, type: 'file', file_name, enabled: true })
    const merged = mergeBody(
      { body: 'a=1&title=old', body_mode: 'urlencoded' },
      { body: JSON.stringify([text('title', 'new'), file('avatar', 'a.png')]), bodyMode: 'multipart' },
    )

    expect(merged).toMatchObject({ body_mode: 'multipart' })
    expect(JSON.parse((merged as { body: string }).body)).toEqual([text('a', '1'), text('title', 'new'), file('avatar', 'a.png')])
  })

  it('switches only a saved Urlencoded body, keeping a Form or Raw body as saved', () => {
    const text = (key: string, value: string) => ({ key, type: 'text', value, enabled: true })
    const file = (key: string, file_name: string) => ({ key, type: 'file', file_name, enabled: true })
    const planned = { body: JSON.stringify([text('title', 'new'), file('avatar', 'a.png')]), bodyMode: 'multipart' as const }

    expect(mergeBody({ body: '{"a":"1"}', body_mode: 'form' }, planned)).toBe('kept')
    expect(mergeBody({ body: '{"a":"1"}', body_mode: 'raw' }, planned)).toBe('kept')
    expect(mergeBody({ body: 'a=1', body_mode: 'urlencoded' }, planned)).toMatchObject({ body_mode: 'multipart' })
  })

  it('keeps a saved body it cannot merge without changing what it sends', () => {
    expect(mergeBody({ body: 'plain text', body_mode: 'raw' }, { body: '{"a":"1"}', bodyMode: 'form' })).toBe('kept')
  })

  it('writes nothing when the request has no body', () => {
    expect(mergeBody({ body: '{"a":"1"}', body_mode: 'form' }, { body: null, bodyMode: null })).toBeNull()
  })
})

describe('maskImportedExample', () => {
  const example = {
    name: 'Login',
    statusCode: 200,
    responseBody: { access_token: 'abcdef123456', user: 'ann' },
    responseHeaders: { 'Set-Cookie': 'sid=abc', 'Content-Type': 'application/json' },
    responseBodyText: null,
    requestMethod: 'POST' as const,
    requestUrl: '/login?api_key=secret123&page=1',
    requestHeaders: { Authorization: 'Bearer abc', Cookie: 'sid=abc', Accept: 'application/json' },
    requestQueryParams: { api_key: 'secret123', page: '1' },
    requestBody: { email: 'a@b.c', password: 'hunter2' },
  }

  it('masks credentials with the rules Save as Example uses', () => {
    const masked = maskImportedExample(example)

    expect(masked.request_headers).toEqual({ Authorization: '[redacted]', Cookie: '[redacted]', Accept: 'application/json' })
    expect(masked.request_url).toBe('/login?api_key=[redacted]&page=1')
    expect(masked.request_query_params).toEqual({ api_key: '[redacted]', page: '1' })
    expect(masked.request_body).toEqual({ email: 'a@b.c', password: '[redacted]' })
    expect(masked.response_headers).toEqual({ 'Set-Cookie': '[redacted]', 'Content-Type': 'application/json' })
    expect(masked.response_body).toEqual({ access_token: '[redacted]', user: 'ann' })
    expect(masked.masked).toBe(true)
  })

  it('masks a credential a response echoes in a link, and a credential-named query param value', () => {
    const masked = maskImportedExample({
      ...example,
      requestBody: null,
      responseBody: { next: 'https://pms.test/items?api_key=secret123&page=2', note: 'token hunter22 used' },
      requestQueryParams: { api_key: 'secret123', session_token: 'hunter22' },
    })

    expect(JSON.stringify(masked.response_body)).not.toContain('secret123')
    expect(JSON.stringify(masked.response_body)).not.toContain('hunter22')
    expect(masked.response_body).toEqual({ next: 'https://pms.test/items?api_key=[redacted]&page=2', note: 'token [redacted] used' })
  })

  it('reports nothing masked for a clean example', () => {
    const clean = maskImportedExample({ ...example, requestHeaders: { Accept: 'x' }, requestQueryParams: null, requestUrl: '/login', requestBody: { a: '1' }, responseBody: { b: 2 }, responseHeaders: null })

    expect(clean.masked).toBe(false)
  })
})

describe('executeEnrich', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function planWith(item: unknown) {
    return buildImportPlan(collection([item], [{ key: 'url', value: 'https://pms.test' }]))
  }

  it('writes the team layer onto the paired endpoint and nothing of the contract', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([
      synced('e-search', 'GET', '/{}/api/v1/items/search', {
        query_params: [{ key: 'page', value: '2', enabled: true }],
        headers: [{ key: 'X-Tenant', value: 'old', enabled: true }],
        field_notes: { 'query:page': 'Ours' },
      }),
    ])
    const plan = planWith({
      id: 'item-9',
      name: 'Search',
      request: {
        method: 'GET',
        description: 'Finds items',
        header: [{ key: 'x-tenant', value: 'acme', description: 'Tenant slug' }],
        url: { raw: '{{url}}/api/v1/items/search?keyword=milk', query: [{ key: 'keyword', value: 'milk', description: 'Search text' }] },
      },
      response: [{ name: 'Found', code: 200, body: '{"items":[]}' }],
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-search' }], 'p1')

    expect(updateEndpoint).toHaveBeenCalledTimes(1)
    const [id, payload] = vi.mocked(updateEndpoint).mock.calls[0]
    expect(id).toBe('e-search')
    expect(payload).toEqual({
      postman_item_id: 'item-9',
      notes: 'Finds items',
      field_notes: { 'query:page': 'Ours', 'query:keyword': 'Search text', 'header:x-tenant': 'Tenant slug' },
      query_params: [{ key: 'page', value: '2', enabled: true }, { key: 'keyword', value: 'milk', enabled: true }],
      headers: [{ key: 'x-tenant', value: 'acme', enabled: true }],
    })
    // Never the contract: no method, path, name, description, folder or resource.
    for (const key of ['method', 'path', 'name', 'description', 'folder_id', 'resource_id']) expect(payload).not.toHaveProperty(key)
    expect(createExample).toHaveBeenCalledWith('e-search', expect.objectContaining({ name: 'Found', response_status_code: 200, order: 0 }))
    expect(result).toMatchObject({ enrichedCount: 1, exampleCreatedCount: 1, exampleUpdatedCount: 0, failed: [] })
  })

  it('updates an example in place only when the same Postman request brought it before, and never a generated one', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-search', 'GET', '/{}/api/v1/items/search', { postman_item_id: 'item-9' })])
    const existing = (id: string, name: string, generated: boolean, order: number) => ({ id, name, generated, order }) as EndpointExample
    vi.mocked(listExamples).mockResolvedValue([existing('x1', 'Found', false, 3), existing('x2', 'Found', true, 0)])
    const plan = planWith({
      id: 'item-9',
      name: 'Search',
      request: { method: 'GET', url: { raw: '{{url}}/api/v1/items/search' } },
      response: [{ name: 'Found', code: 200, body: '{"n":2}' }, { name: 'Empty', code: 404, body: '{}' }],
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-search' }], 'p1')

    expect(updateExample).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updateExample).mock.calls[0][0]).toBe('x1')
    expect(createExample).toHaveBeenCalledWith('e-search', expect.objectContaining({ name: 'Empty', order: 4 }))
    expect(result).toMatchObject({ exampleCreatedCount: 1, exampleUpdatedCount: 1 })
  })

  it('adds a new example instead of overwriting a same-named one it did not bring', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-search', 'GET', '/{}/api/v1/items/search', { postman_item_id: 'someone-else' })])
    vi.mocked(listExamples).mockResolvedValue([{ id: 'mine', name: '200 OK', generated: false, order: 0 } as EndpointExample])
    const plan = planWith({
      id: 'item-9',
      name: 'Search',
      request: { method: 'GET', url: { raw: '{{url}}/api/v1/items/search' } },
      response: [{ name: '200 OK', code: 200, body: '{"n":2}' }],
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-search' }], 'p1')

    expect(updateExample).not.toHaveBeenCalled()
    expect(createExample).toHaveBeenCalledWith('e-search', expect.objectContaining({ name: '200 OK', order: 1 }))
    expect(result).toMatchObject({ exampleCreatedCount: 1, exampleUpdatedCount: 0 })
  })

  it('merges two requests paired to one endpoint cumulatively and keeps the first one’s example', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-search', 'GET', '/{}/api/v1/items/search')])
    const plan = buildImportPlan(collection([
      { id: 'a', name: 'A', request: { method: 'GET', header: [{ key: 'X-A', value: '1' }], url: { raw: '{{url}}/api/v1/items/search' } }, response: [{ name: '200 OK', code: 200, body: '{"a":1}' }] },
      { id: 'b', name: 'B', request: { method: 'GET', header: [{ key: 'X-B', value: '2' }], url: { raw: '{{url}}/api/v1/items/search' } }, response: [{ name: '200 OK', code: 200, body: '{"b":1}' }] },
    ]))
    vi.mocked(listExamples).mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'xa', name: '200 OK', generated: false, order: 0 } as EndpointExample])

    await executeEnrich(plan, plan.endpoints.map((p) => ({ planId: p._id, endpointId: 'e-search' })), 'p1')

    const second = vi.mocked(updateEndpoint).mock.calls[1][1]
    expect(second.headers).toEqual([{ key: 'X-A', value: '1', enabled: true }, { key: 'X-B', value: '2', enabled: true }])
    expect(updateExample).not.toHaveBeenCalled()
    expect(createExample).toHaveBeenCalledTimes(2)
  })

  it('leaves credential headers off the endpoint and counts them', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-search', 'GET', '/{}/api/v1/items/search')])
    const plan = planWith({
      name: 'Search',
      request: {
        method: 'GET',
        header: [{ key: 'Authorization', value: 'Bearer abc' }, { key: 'Cookie', value: 'sid=1' }, { key: 'X-Session-Key', value: 'k' }, { key: 'Accept', value: 'application/json' }],
        url: { raw: '{{url}}/api/v1/items/search' },
      },
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-search' }], 'p1')

    expect(vi.mocked(updateEndpoint).mock.calls[0][1].headers).toEqual([{ key: 'Accept', value: 'application/json', enabled: true }])
    expect(result.credentialCount).toBe(3)
  })

  it('leaves credential-named query params, the auth query param and credential body fields off the endpoint', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([
      synced('e-a', 'POST', '/{}/api/v1/items', {
        auth_type: 'api_key',
        auth_config: { type: 'api_key', keyLocation: 'query', keyParamName: 'sig' } as Endpoint['auth_config'],
        body: '{"name":"mine","password":"ours"}',
        body_mode: 'form',
      }),
    ])
    const plan = planWith({
      name: 'Create',
      request: {
        method: 'POST',
        url: { raw: '{{url}}/api/v1/items?page=1&api_key=sk_live_123&sig=abc', query: [{ key: 'page', value: '1' }, { key: 'api_key', value: 'sk_live_123' }, { key: 'sig', value: 'abc' }] },
        body: { mode: 'raw', raw: '{"name":"new","password":"hunter2","profile":{"api_key":"k","bio":"b"}}' },
      },
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-a' }], 'p1')

    const payload = vi.mocked(updateEndpoint).mock.calls[0][1]
    expect(payload.query_params).toEqual([{ key: 'page', value: '1', enabled: true }])
    expect(JSON.parse(payload.body as string)).toEqual({ name: 'new', password: 'ours', profile: { bio: 'b' } })
    expect(result.credentialCount).toBe(2 + 2)
  })

  it.each([
    ['the Postman request’s auth', { type: 'apikey', apikey: [{ key: 'key', value: 'sig' }, { key: 'value', value: 'LITERALSIGNATURE1' }, { key: 'in', value: 'query' }] }, {}],
    ['the saved endpoint’s auth', undefined, { auth_type: 'api_key' as const, auth_config: { type: 'api_key', keyLocation: 'query', keyParamName: 'sig' } as Endpoint['auth_config'] }],
  ])('masks in an example the query param written by %s', async (_source, auth, saved) => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-search', 'GET', '/{}/api/v1/items/search', saved)])
    const url = '{{url}}/api/v1/items/search?sig=LITERALSIGNATURE1'
    const plan = planWith({
      name: 'Search',
      request: { method: 'GET', url: { raw: url }, auth },
      response: [{ name: 'OK', code: 200, body: '{"sent":"LITERALSIGNATURE1"}', originalRequest: { method: 'GET', url: { raw: url } } }],
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-search' }], 'p1')

    const stored = vi.mocked(createExample).mock.calls[0][1]
    expect(stored.request_url).toBe('{{url}}/api/v1/items/search?sig=[redacted]')
    expect(stored.response_body).toEqual({ sent: '[redacted]' })
    expect(result.maskedExampleCount).toBe(1)
  })

  it('keeps a keyword search param, which only looks like a key', () => {
    expect(withoutCredentialFields({ body: '{"keyword":"milk"}', bodyMode: 'form' }).removed).toBe(0)
  })

  it('writes no body at all when every field of it is a credential', () => {
    expect(withoutCredentialFields({ body: '{"password":"x","token":"y"}', bodyMode: 'form' })).toEqual({ body: null, bodyMode: null, removed: 2 })
    expect(withoutCredentialFields({ body: 'password=x&name=n', bodyMode: 'urlencoded' })).toEqual({ body: 'name=n', bodyMode: 'urlencoded', removed: 1 })
  })

  it('truncates a long description to the notes limit, counts only endpoints that received something, and adds the collection variables', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-a', 'GET', '/{}/api/v1/items/search'), synced('e-b', 'GET', '/{}/api/v1/items')])
    const plan = buildImportPlan(collection([
      { name: 'Long', request: { method: 'GET', description: 'x'.repeat(10500), url: { raw: '{{url}}/api/v1/items/search' } } },
      { name: 'Empty', request: { method: 'GET', url: { raw: '{{url}}/api/v1/items' } } },
    ], [{ key: 'region', value: 'eu' }]))

    const result = await executeEnrich(plan, plan.endpoints.map((p, i) => ({ planId: p._id, endpointId: i === 0 ? 'e-a' : 'e-b' })), 'p1')

    expect(vi.mocked(updateEndpoint).mock.calls[0][1].notes).toHaveLength(10000)
    // The pairing is still remembered for the second, which received nothing else.
    expect(vi.mocked(updateEndpoint).mock.calls[1][1]).toEqual({ postman_item_id: 'path:Empty' })
    expect(result.enrichedCount).toBe(1)
    expect(importCollectionVariables).toHaveBeenCalledWith('p1', plan.collectionVariables)
  })

  it('reports a body it could not merge and a failed save, and carries on', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([
      synced('e-a', 'POST', '/{}/api/v1/items', { body: 'plain text', body_mode: 'raw' }),
      synced('e-b', 'GET', '/{}/api/v1/items/search'),
    ])
    vi.mocked(updateEndpoint).mockRejectedValueOnce(new Error('Nope')).mockResolvedValueOnce({} as Endpoint)
    const plan = buildImportPlan(collection([
      { name: 'Create', request: { method: 'POST', url: { raw: '{{url}}/api/v1/items' }, body: { mode: 'raw', raw: '{"a":"1"}' } } },
      { name: 'Search', request: { method: 'GET', description: 'Finds', url: { raw: '{{url}}/api/v1/items/search' } } },
    ]))

    const result = await executeEnrich(plan, [
      { planId: plan.endpoints[0]._id, endpointId: 'e-a' },
      { planId: plan.endpoints[1]._id, endpointId: 'e-b' },
    ], 'p1')

    expect(result.failed).toEqual([{ name: 'Create', message: 'Nope' }])
    expect(result.keptBodyNames).toEqual(['Create'])
    expect(result.enrichedCount).toBe(1)
  })

  it('turns an Urlencoded endpoint into Form-data from a file request', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([
      synced('e-create', 'POST', '/{}/api/v1/items', { body: 'a=1', body_mode: 'urlencoded' }),
    ])
    const plan = planWith({
      name: 'Create',
      request: {
        method: 'POST',
        url: { raw: '{{url}}/api/v1/items' },
        body: {
          mode: 'formdata',
          formdata: [
            { key: 'title', value: 'new', type: 'text' },
            { key: 'avatar', type: 'file', src: '/tmp/a.png' },
          ],
        },
      },
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-create' }], 'p1')

    const payload = vi.mocked(updateEndpoint).mock.calls[0][1]
    expect(payload.body_mode).toBe('multipart')
    expect(JSON.parse(payload.body as string)).toEqual([
      { key: 'a', type: 'text', value: '1', enabled: true },
      { key: 'title', type: 'text', value: 'new', enabled: true },
      { key: 'avatar', type: 'file', file_name: 'a.png', enabled: true },
    ])
    expect(result.keptBodyNames).toEqual([])
    expect(result.enrichedCount).toBe(1)
  })

  it("writes a request's token-script rule onto the endpoint", async () => {
    vi.mocked(listEndpoints).mockResolvedValue([synced('e-login', 'POST', '/login')])
    const plan = planWith({
      id: 'item-login',
      name: 'Login',
      event: [{ listen: 'test', script: { exec: ["pm.environment.set('accessToken', pm.response.json().token);"] } }],
      request: {
        method: 'POST',
        url: { raw: '{{url}}/login' },
      },
      response: [],
    })

    const result = await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-login' }], 'p1')

    expect(updateEndpoint).toHaveBeenCalledTimes(1)
    const [id, payload] = vi.mocked(updateEndpoint).mock.calls[0]
    expect(id).toBe('e-login')
    expect(payload.chain_rules).toEqual([{ json_path: 'token', variable_key: 'accessToken', scope: 'env' }])
    // The rule is the only thing this request adds, yet it counts as enriched.
    expect(result.enrichedCount).toBe(1)
  })

  it('keeps a rule the endpoint already has for the same variable and adds the others', async () => {
    vi.mocked(listEndpoints).mockResolvedValue([
      synced('e-login', 'POST', '/login', {
        chain_rules: [{ json_path: 'other', variable_key: 'accessToken', scope: 'env' }],
      }),
    ])
    const plan = planWith({
      id: 'item-login',
      name: 'Login',
      event: [
        { listen: 'test', script: { exec: ["pm.environment.set('accessToken', pm.response.json().token);"] } },
        { listen: 'test', script: { exec: ["pm.environment.set('refreshToken', pm.response.json().refresh_token);"] } },
      ],
      request: {
        method: 'POST',
        url: { raw: '{{url}}/login' },
      },
      response: [],
    })

    await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-login' }], 'p1')

    const payload = vi.mocked(updateEndpoint).mock.calls[0][1]
    expect(payload.chain_rules).toEqual([
      { json_path: 'other', variable_key: 'accessToken', scope: 'env' },
      { json_path: 'refresh_token', variable_key: 'refreshToken', scope: 'env' },
    ])
    expect(payload.chain_rules).toHaveLength(2)
  })

  it('caps the total rules at 50, dropping the rest', async () => {
    const saved = Array.from({ length: 49 }, (_, i) => ({
      json_path: `p${i}`,
      variable_key: `saved${i}`,
      scope: 'env' as const,
    }))
    vi.mocked(listEndpoints).mockResolvedValue([
      synced('e-login', 'POST', '/login', { chain_rules: saved }),
    ])
    const plan = planWith({
      id: 'item-login',
      name: 'Login',
      event: [
        { listen: 'test', script: { exec: ["pm.environment.set('newA', pm.response.json().a);"] } },
        { listen: 'test', script: { exec: ["pm.environment.set('newB', pm.response.json().b);"] } },
      ],
      request: {
        method: 'POST',
        url: { raw: '{{url}}/login' },
      },
      response: [],
    })

    await executeEnrich(plan, [{ planId: plan.endpoints[0]._id, endpointId: 'e-login' }], 'p1')

    const payload = vi.mocked(updateEndpoint).mock.calls[0][1]
    expect(payload.chain_rules).toHaveLength(50)
    expect(payload.chain_rules!.slice(0, 49)).toEqual(saved)
    expect(payload.chain_rules![49]).toEqual({ json_path: 'a', variable_key: 'newA', scope: 'env' })
  })
})

describe('script rules in the counts, left-out list and not brought over', () => {
  function planWith(item: unknown) {
    return buildImportPlan(collection([item], [{ key: 'url', value: 'https://pms.test' }]))
  }

  it('no longer lists Extractions rules under not brought over, and counts rules', () => {
    const plan = planWith({
      id: 'item-login',
      name: 'Login',
      event: [{ listen: 'test', script: { exec: ["pm.environment.set('accessToken', pm.response.json().token);"] } }],
      request: {
        method: 'POST',
        url: { raw: '{{url}}/login' },
      },
    })

    const groups = notBroughtOver(plan, [plan.endpoints[0]._id])
    expect(groups.some((g) => g.what === "test-script Extractions rules")).toBe(false)
    expect(enrichCounts(plan.endpoints[0]).rules).toBe(1)
  })

  it('leftOutRequests carries the plan id', () => {
    const plan = planWith({ id: 'item-login', name: 'Login', request: { method: 'GET', url: { raw: '{{url}}/login' } } })
    const matches: EnrichMatch[] = [{ kind: 'unmatched', planId: plan.endpoints[0]._id }]

    const leftOut = leftOutRequests(plan, matches, {}, new Set())

    expect(leftOut).toEqual([{ name: 'Login', method: 'GET', path: '{{url}}/login', reason: 'No match', planId: plan.endpoints[0]._id }])
  })
})
