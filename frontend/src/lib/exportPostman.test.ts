import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  buildPostmanCollection,
  buildPostmanEnvironments,
  postmanCollectionFileName,
  postmanEnvironmentFileName,
  toPostmanAuth,
  POSTMAN_V21_SCHEMA,
  type PostmanExportEnvironment,
  type PostmanExportSource,
  type PostmanFolderItem,
  type PostmanRequestItem,
} from './exportPostman'
import { buildImportPlan, executeImport } from './importPostman'
import type { AuthConfig } from './authInjector'
import type { Endpoint } from '@/types/endpoint'
import type { EndpointExample } from '@/types/example'
import type { Folder } from '@/types/folder'
import type { Project } from '@/types/project'
import type { ProjectVariable } from '@/types/variable'

// ── API mocks (the round trip runs the real importer against these) ───────────

vi.mock('@/features/projects/api', () => ({ createProject: vi.fn() }))
vi.mock('@/features/folders/api', () => ({ createFolder: vi.fn(), listFolders: vi.fn() }))
vi.mock('@/features/endpoints/api', () => ({ createEndpoint: vi.fn(), updateEndpoint: vi.fn(), listEndpoints: vi.fn() }))
vi.mock('@/features/dtos/api', () => ({ createDTO: vi.fn() }))
vi.mock('@/features/resources/api', () => ({ createResource: vi.fn() }))
vi.mock('@/features/fields/api', () => ({ createFieldForDTO: vi.fn(), createBatchFieldsForDTO: vi.fn(), createBatchFieldsForResource: vi.fn() }))
vi.mock('@/features/examples/api', () => ({ createExample: vi.fn(), listExamples: vi.fn() }))
vi.mock('@/features/variables/api', () => ({
  createEnvironment: vi.fn(),
  createEnvironmentVariable: vi.fn(),
  createProjectVariable: vi.fn(),
  listProjectVariables: vi.fn(),
  listEnvironments: vi.fn(),
  listEnvironmentVariables: vi.fn(),
  listGlobalVariables: vi.fn(),
  updateEnvironmentVariable: vi.fn(),
}))

import { createProject } from '@/features/projects/api'
import { createFolder } from '@/features/folders/api'
import { createEndpoint } from '@/features/endpoints/api'
import { createDTO } from '@/features/dtos/api'
import { createExample } from '@/features/examples/api'
import {
  createEnvironmentVariable,
  createProjectVariable,
  listEnvironments,
  listEnvironmentVariables,
  listGlobalVariables,
  listProjectVariables,
} from '@/features/variables/api'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const TS = '2026-09-26T00:00:00Z'

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Shop API',
    description: 'Storefront endpoints',
    base_url: 'https://api.example.com',
    default_auth_type: 'bearer',
    default_auth_config: { type: 'bearer', token: '{{token}}' },
    is_verified: false,
    my_role: 'owner',
    my_can_edit: true,
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    created_at: TS,
    updated_at: TS,
    ...overrides,
  }
}

function folder(id: string, name: string, parentId: string | null, order = 0): Folder {
  return { id, project_id: 'p1', parent_id: parentId, name, order, created_at: TS, updated_at: TS }
}

function endpoint(id: string, overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id,
    project_id: 'p1',
    folder_id: null,
    order: 0,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    method: 'GET',
    path: `/${id}`,
    name: id,
    description: null,
    auth_type: 'inherit',
    auth_config: null,
    query_params: null,
    headers: null,
    path_params: null,
    body: null,
    body_mode: null,
    is_local: false,
    source: null,
    created_at: TS,
    updated_at: TS,
    ...overrides,
  }
}

function example(id: string, overrides: Partial<EndpointExample> = {}): EndpointExample {
  return {
    id,
    endpoint_id: 'e1',
    name: id,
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
    created_at: TS,
    updated_at: TS,
    ...overrides,
  }
}

function variable(key: string, value: string | null): ProjectVariable {
  return { id: `v-${key}`, project_id: 'p1', key, value, created_at: TS, updated_at: TS }
}

function source(overrides: Partial<PostmanExportSource> = {}): PostmanExportSource {
  return { project: project(), folders: [], endpoints: [], examplesByEndpoint: {}, variables: [], environments: [], ...overrides }
}

function environment(name: string, values: Record<string, string | null>): PostmanExportEnvironment {
  return { name, variables: Object.entries(values).map(([key, value]) => ({ key, value })) }
}

const NO_VALUES = { includeVariableValues: false }

function requestItem(item: unknown): PostmanRequestItem {
  return item as PostmanRequestItem
}

// ── buildPostmanCollection ────────────────────────────────────────────────────

describe('buildPostmanCollection', () => {
  it('writes a v2.1 collection named after the project, with its description', () => {
    const col = buildPostmanCollection(source(), NO_VALUES)
    expect(col.info).toEqual({ name: 'Shop API', description: 'Storefront endpoints', schema: POSTMAN_V21_SCHEMA })
  })

  it('writes the Base URL as a baseUrl collection variable and prefixes every relative path with it', () => {
    const col = buildPostmanCollection(source({ endpoints: [endpoint('e1', { path: '/users/:id' })] }), NO_VALUES)
    expect(col.variable[0]).toEqual({ key: 'baseUrl', value: 'https://api.example.com' })
    expect(requestItem(col.item[0]).request.url).toEqual({
      raw: '{{baseUrl}}/users/:id',
      host: ['{{baseUrl}}'],
      path: ['users', ':id'],
      variable: [{ key: 'id', value: '' }],
    })
  })

  it('leaves an absolute-URL path alone, and writes no baseUrl when the project has none', () => {
    const col = buildPostmanCollection(
      source({ project: project({ base_url: null }), endpoints: [endpoint('e1', { path: 'https://other.example.com/ping' })] }),
      NO_VALUES,
    )
    expect(col.variable).toEqual([])
    expect(requestItem(col.item[0]).request.url).toEqual({ raw: 'https://other.example.com/ping' })
  })

  it('writes query params (disabled ones kept, but not in raw) and path param values', () => {
    const col = buildPostmanCollection(source({
      endpoints: [endpoint('e1', {
        path: '/users/:id',
        path_params: { id: '42' },
        query_params: [
          { key: 'page', value: '2', enabled: true },
          { key: 'debug', value: '1', enabled: false },
        ],
      })],
    }), NO_VALUES)
    const url = requestItem(col.item[0]).request.url
    expect(url.raw).toBe('{{baseUrl}}/users/:id?page=2')
    expect(url.query).toEqual([{ key: 'page', value: '2' }, { key: 'debug', value: '1', disabled: true }])
    expect(url.variable).toEqual([{ key: 'id', value: '42' }])
  })

  it('exports variable values only when asked to, credential-looking ones only when asked for too, and never the reserved baseUrl row', () => {
    const vars = [variable('tenant', 'acme'), variable('secret', 's3cret'), variable('baseUrl', 'https://stale')]
    const without = buildPostmanCollection(source({ variables: vars }), NO_VALUES)
    const withValues = buildPostmanCollection(source({ variables: vars }), { includeVariableValues: true })
    const withCredentials = buildPostmanCollection(source({ variables: vars }), { includeVariableValues: true, includeCredentialValues: true })
    expect(without.variable).toEqual([
      { key: 'baseUrl', value: 'https://api.example.com' },
      { key: 'tenant', value: '' },
      { key: 'secret', value: '' },
    ])
    expect(withValues.variable).toEqual([
      { key: 'baseUrl', value: 'https://api.example.com' },
      { key: 'tenant', value: 'acme' },
      { key: 'secret', value: '' },
    ])
    expect(withCredentials.variable).toContainEqual({ key: 'secret', value: 's3cret' })
    // Credentials need values on as well.
    expect(buildPostmanCollection(source({ variables: vars }), { includeVariableValues: false, includeCredentialValues: true }).variable)
      .toContainEqual({ key: 'secret', value: '' })
  })

  it('exports environment variable names once each, after the project variables', () => {
    const col = buildPostmanCollection(source({
      variables: [variable('tenant', 'acme')],
      environments: [environment('dev', { token: 't', Tenant: 'x', baseUrl: 'https://stale', region: 'eu' }), environment('prod', { TOKEN: 't', region: 'us' })],
    }), { includeVariableValues: true })
    expect(col.variable).toEqual([
      { key: 'baseUrl', value: 'https://api.example.com' },
      { key: 'tenant', value: 'acme' },
      { key: 'token', value: '' },
      { key: 'region', value: '' },
    ])
  })

  it('gives a collection variable the value every environment shares, unless it looks like a credential (UX-export-roundtrip)', () => {
    const environments = [
      environment('dev', { apiVersion: 'v2', pageSize: '20', apiHost: 'https://dev.example.com', token: 'same', note: '' }),
      environment('prod', { apiVersion: 'v2', pageSize: '50', apiHost: 'https://example.com', token: 'same', note: '' }),
    ]
    const withValues = buildPostmanCollection(source({ environments }), { includeVariableValues: true, includeCredentialValues: true })
    expect(withValues.variable).toEqual([
      { key: 'baseUrl', value: 'https://api.example.com' },
      { key: 'apiVersion', value: 'v2' },
      { key: 'pageSize', value: '' },
      { key: 'apiHost', value: '' },
      { key: 'token', value: '' },
      { key: 'note', value: '' },
    ])
    // A key missing from one environment isn't shared, and values stay out unless asked for.
    const partial = [environment('dev', { apiVersion: 'v2' }), environment('prod', {})]
    expect(buildPostmanCollection(source({ environments: partial }), { includeVariableValues: true }).variable)
      .toContainEqual({ key: 'apiVersion', value: '' })
    expect(buildPostmanCollection(source({ environments }), NO_VALUES).variable).toContainEqual({ key: 'apiVersion', value: '' })
  })

  it('nests folders in order, subfolders before requests', () => {
    const col = buildPostmanCollection(source({
      folders: [folder('f2', 'Second', null, 1), folder('f1', 'First', null, 0), folder('f1a', 'Inner', 'f1')],
      endpoints: [
        endpoint('root', { order: 0 }),
        endpoint('b', { folder_id: 'f1', order: 1 }),
        endpoint('a', { folder_id: 'f1', order: 0 }),
        endpoint('deep', { folder_id: 'f1a' }),
      ],
    }), NO_VALUES)
    expect(col.item.map((i) => i.name)).toEqual(['First', 'Second', 'root'])
    const first = col.item[0] as PostmanFolderItem
    expect(first.item.map((i) => i.name)).toEqual(['Inner', 'a', 'b'])
    expect((first.item[0] as PostmanFolderItem).item.map((i) => i.name)).toEqual(['deep'])
  })

  it('places an endpoint whose folder is missing at the root instead of dropping it', () => {
    const col = buildPostmanCollection(source({ endpoints: [endpoint('orphan', { folder_id: 'gone' })] }), NO_VALUES)
    expect(col.item.map((i) => i.name)).toEqual(['orphan'])
  })

  it('exports a URL-encoded body the import brought in from form-data back as form-data', () => {
    const multipart = { key: 'Content-Type', value: 'multipart/form-data', enabled: false }
    const col = buildPostmanCollection(source({
      endpoints: [
        endpoint('upload', { method: 'POST', body_mode: 'urlencoded', body: 'title=Cover&alt=%7B%7Balt%7D%7D', headers: [multipart] }),
        endpoint('sent', { method: 'POST', body_mode: 'urlencoded', body: 'a=1', headers: [{ ...multipart, enabled: true }] }),
      ],
    }), NO_VALUES)
    const [upload, sent] = col.item.map((i) => requestItem(i).request)
    expect(upload.body).toEqual({
      mode: 'formdata',
      formdata: [{ key: 'title', value: 'Cover', type: 'text' }, { key: 'alt', value: '{{alt}}', type: 'text' }],
    })
    expect(upload.header).toEqual([{ key: 'Content-Type', value: 'multipart/form-data', disabled: true }])
    // Only the import's turned-off header marks it; a header someone turned on is sent as it is.
    expect(sent.body).toEqual({ mode: 'urlencoded', urlencoded: [{ key: 'a', value: '1' }] })
  })

  it('exports Form and Raw bodies as raw JSON and URL-encoded bodies as urlencoded rows', () => {
    const col = buildPostmanCollection(source({
      endpoints: [
        endpoint('form', { method: 'POST', body_mode: 'form', body: '{\n  "name": "Ann"\n}' }),
        endpoint('raw', { method: 'PUT', body_mode: 'raw', body: '[1, 2]' }),
        endpoint('enc', { method: 'PATCH', body_mode: 'urlencoded', body: 'a=1&msg=hello%20there&t=%7B%7Btoken%7D%7D' }),
        endpoint('get', { method: 'GET', body_mode: 'raw', body: '{"q":true}' }),
      ],
    }), NO_VALUES)
    const [form, raw, enc, get] = col.item.map((i) => requestItem(i).request.body)
    expect(form).toEqual({ mode: 'raw', raw: '{\n  "name": "Ann"\n}', options: { raw: { language: 'json' } } })
    expect(raw).toEqual({ mode: 'raw', raw: '[1, 2]', options: { raw: { language: 'json' } } })
    expect(enc).toEqual({
      mode: 'urlencoded',
      urlencoded: [{ key: 'a', value: '1' }, { key: 'msg', value: 'hello there' }, { key: 't', value: '{{token}}' }],
    })
    // A GET can carry a body (Postman sends it too), so it is exported like any other raw body.
    expect(get).toEqual({ mode: 'raw', raw: '{"q":true}', options: { raw: { language: 'json' } } })
  })

  it('writes the project Default Auth as collection auth, and no collection auth for none', () => {
    expect(buildPostmanCollection(source(), NO_VALUES).auth).toEqual({
      type: 'bearer',
      bearer: [{ key: 'token', value: '{{token}}', type: 'string' }],
    })
    const none = buildPostmanCollection(source({ project: project({ default_auth_type: 'none', default_auth_config: null }) }), NO_VALUES)
    expect(none.auth).toBeUndefined()
  })

  it('exports examples as saved responses, in order', () => {
    const col = buildPostmanCollection(source({
      endpoints: [endpoint('e1', { method: 'POST' })],
      examplesByEndpoint: {
        e1: [
          example('Created', {
            order: 1,
            response_status_code: 201,
            response_body: { id: 7 },
            request_method: 'POST',
            request_url: 'https://api.example.com/e1?dry=1',
            request_headers: { 'X-Tenant': 'acme' },
            request_query_params: { dry: '1' },
            request_body: { name: 'Ann' },
          }),
          example('Empty', { order: 0, response_status_code: 204 }),
        ],
      },
    }), NO_VALUES)
    const [empty, created] = requestItem(col.item[0]).response
    expect(empty).toMatchObject({ name: 'Empty', code: 204, body: '', header: [] })
    expect(created).toEqual({
      name: 'Created',
      code: 201,
      _postman_previewlanguage: 'json',
      header: [{ key: 'Content-Type', value: 'application/json' }],
      body: JSON.stringify({ id: 7 }, null, 2),
      originalRequest: {
        method: 'POST',
        header: [{ key: 'X-Tenant', value: 'acme' }],
        url: { raw: 'https://api.example.com/e1?dry=1', query: [{ key: 'dry', value: '1' }] },
        body: { mode: 'raw', raw: JSON.stringify({ name: 'Ann' }, null, 2), options: { raw: { language: 'json' } } },
      },
    })
  })

  it('exports saved response headers as written and a text body with a matching preview (UX-examples-text-headers)', () => {
    const col = buildPostmanCollection(source({
      endpoints: [endpoint('e1')],
      examplesByEndpoint: {
        e1: [
          example('Rate limited', { response_status_code: 429, response_headers: { 'Retry-After': '30' }, response_body_text: 'Slow down' }),
          example('Page', { order: 1, response_headers: { 'Content-Type': 'text/html; charset=utf-8' }, response_body_text: '<p>Hi</p>' }),
          example('JSON', { order: 2, response_headers: { 'X-Total-Count': '3' }, response_body: { id: 1 } }),
        ],
      },
    }), NO_VALUES)
    const [limited, page, json] = requestItem(col.item[0]).response
    expect(limited).toMatchObject({ code: 429, _postman_previewlanguage: 'text', header: [{ key: 'Retry-After', value: '30' }], body: 'Slow down' })
    expect(page).toMatchObject({ _postman_previewlanguage: 'html', body: '<p>Hi</p>' })
    expect(json).toMatchObject({ _postman_previewlanguage: 'json', header: [{ key: 'X-Total-Count', value: '3' }], body: JSON.stringify({ id: 1 }, null, 2) })
  })

  // An example stored by a plain Postman import before it masked examples (UX-export-legacy-example-credentials).
  const legacy = example('Login', {
    request_method: 'POST',
    request_url: 'https://api.example.com/login?api_key=LEGACYKEY123&page=2',
    request_headers: { Authorization: 'Bearer LEGACYTOKEN456', 'X-Tenant': 'acme', 'X-Ref': '{{tenant}}' },
    request_query_params: { api_key: 'LEGACYKEY123', page: '2' },
    request_body: { username: 'ann', password: 'LEGACYPASS789' },
    response_headers: { 'Set-Cookie': 'session=LEGACYCOOKIE000', 'Content-Type': 'application/json' },
    response_body: { access_token: 'LEGACYACCESS111', name: 'Ann' },
  })
  const legacySource = () => source({ endpoints: [endpoint('e1', { method: 'POST' })], examplesByEndpoint: { e1: [legacy] } })
  const LEGACY_SECRETS = /LEGACYKEY123|LEGACYTOKEN456|LEGACYPASS789|LEGACYCOOKIE000|LEGACYACCESS111/

  it('masks credentials an older stored example still holds unless both credential boxes are ticked', () => {
    for (const options of [NO_VALUES, { includeVariableValues: true }, { includeVariableValues: false, includeCredentialValues: true }]) {
      const col = buildPostmanCollection(legacySource(), options)
      expect(JSON.stringify(col)).not.toMatch(LEGACY_SECRETS)
      const [login] = requestItem(col.item[0]).response
      expect(login.originalRequest.header).toEqual(expect.arrayContaining([
        { key: 'Authorization', value: '[redacted]' },
        { key: 'X-Tenant', value: 'acme' },
        { key: 'X-Ref', value: '{{tenant}}' },
      ]))
      expect(login.originalRequest.url.query).toEqual([{ key: 'api_key', value: '[redacted]' }, { key: 'page', value: '2' }])
      expect(login.originalRequest.body).toMatchObject({ mode: 'raw', raw: JSON.stringify({ username: 'ann', password: '[redacted]' }, null, 2) })
      expect(JSON.parse(login.body)).toEqual({ access_token: '[redacted]', name: 'Ann' })
    }
  })

  it('keeps search params whose names merely contain key or auth, and their echoes', () => {
    const search = example('Search', {
      request_url: 'https://api.example.com/items?keyword=shoes-red&author=jane-doe',
      request_query_params: { keyword: 'shoes-red', author: 'jane-doe' },
      response_body: { keyword_echo: 'shoes-red', by: 'jane-doe' },
    })
    const col = buildPostmanCollection(source({ endpoints: [endpoint('e1')], examplesByEndpoint: { e1: [search] } }), NO_VALUES)
    const [saved] = requestItem(col.item[0]).response
    expect(saved.originalRequest.url.query).toEqual([{ key: 'keyword', value: 'shoes-red' }, { key: 'author', value: 'jane-doe' }])
    expect(JSON.parse(saved.body)).toEqual({ keyword_echo: 'shoes-red', by: 'jane-doe' })
  })

  // Keeps existing behaviour: both boxes ticked still writes the clear values.
  it('writes an older stored example as saved when both credential boxes are ticked', () => {
    const clear = JSON.stringify(buildPostmanCollection(legacySource(), { includeVariableValues: true, includeCredentialValues: true }))
    for (const secret of ['LEGACYKEY123', 'LEGACYTOKEN456', 'LEGACYPASS789', 'LEGACYCOOKIE000', 'LEGACYACCESS111']) {
      expect(clear).toContain(secret)
    }
  })

  // Keeps existing behaviour: a "From contract" example is not masked.
  it('leaves a contract-generated example as generated', () => {
    const generated = example('From contract', { generated: true, response_body: { token: 'string', name: 'string' } })
    const col = buildPostmanCollection(source({ endpoints: [endpoint('e1')], examplesByEndpoint: { e1: [generated] } }), NO_VALUES)
    expect(JSON.parse(requestItem(col.item[0]).response[0].body)).toEqual({ token: 'string', name: 'string' })
  })

  it('keeps a list body of a stored example when masking it', () => {
    const list = example('Users', {
      request_method: 'POST',
      request_body: [{ name: 'Ann' }, { name: 'Bob', password: 'LISTPASS123' }] as unknown as Record<string, unknown>,
      response_body: [{ id: 1, name: 'Ann' }, { id: 2, name: 'Bob' }] as unknown as Record<string, unknown>,
    })
    const col = buildPostmanCollection(source({ endpoints: [endpoint('e1', { method: 'POST' })], examplesByEndpoint: { e1: [list] } }), NO_VALUES)
    const [users] = requestItem(col.item[0]).response
    expect(JSON.parse(users.body)).toEqual([{ id: 1, name: 'Ann' }, { id: 2, name: 'Bob' }])
    expect(users.originalRequest.body).toMatchObject({ mode: 'raw', raw: JSON.stringify([{ name: 'Ann' }, { name: 'Bob', password: '[redacted]' }], null, 2) })
  })
})

// ── toPostmanAuth ─────────────────────────────────────────────────────────────

describe('toPostmanAuth', () => {
  it('maps inherit to no auth block and none to noauth', () => {
    expect(toPostmanAuth('inherit', null)).toBeUndefined()
    expect(toPostmanAuth('none', null)).toEqual({ type: 'noauth' })
  })

  it('resolves legacy variable-name fields the way authInjector sends them', () => {
    expect(toPostmanAuth('bearer', { type: 'bearer', tokenVariable: 'jwt' })?.bearer).toEqual([
      { key: 'token', value: '{{jwt}}', type: 'string' },
    ])
    expect(toPostmanAuth('bearer', null)?.bearer).toEqual([{ key: 'token', value: '{{token}}', type: 'string' }])
    expect(toPostmanAuth('basic', { type: 'basic' })?.basic).toEqual([
      { key: 'username', value: '{{username}}', type: 'string' },
      { key: 'password', value: '{{password}}', type: 'string' },
    ])
    expect(toPostmanAuth('api_key', { type: 'api_key', keyVariable: 'myKey' })?.apikey).toEqual([
      { key: 'key', value: 'X-API-Key', type: 'string' },
      { key: 'value', value: '{{myKey}}', type: 'string' },
      { key: 'in', value: 'header', type: 'string' },
    ])
  })

  it('sends a custom bearer scheme as the whole Authorization header value', () => {
    expect(toPostmanAuth('bearer', { type: 'bearer', token: '{{t}}', scheme: 'Token' })).toEqual({
      type: 'apikey',
      apikey: [
        { key: 'key', value: 'Authorization', type: 'string' },
        { key: 'value', value: 'Token {{t}}', type: 'string' },
        { key: 'in', value: 'header', type: 'string' },
      ],
    })
  })
})

describe('toPostmanAuth — literal secrets', () => {
  const value = (auth: ReturnType<typeof toPostmanAuth>, key: string) =>
    (auth?.bearer ?? auth?.basic ?? auth?.apikey ?? auth?.oauth2 as Array<{ key: string; value: string }>)?.find((e) => e.key === key)?.value

  it('masks a typed Bearer token, Basic password, custom-scheme token and OAuth2 secret unless credentials are asked for', () => {
    const bearer = { type: 'bearer', token: 'LITERALTOKEN777' } as const
    const basic = { type: 'basic', username: 'ann', password: 'hunter2' } as const
    const custom = { type: 'bearer', token: 'LITERALTOKEN777', scheme: 'Token' } as const
    const oauth2 = { type: 'oauth2', token_url: 'https://auth.test/token', client_id: 'app', client_secret: 'sekret-1' } as const

    expect(value(toPostmanAuth('bearer', bearer), 'token')).toBe('')
    expect(value(toPostmanAuth('basic', basic), 'password')).toBe('')
    expect(value(toPostmanAuth('basic', basic), 'username')).toBe('ann')
    expect(value(toPostmanAuth('bearer', custom), 'value')).toBe('')
    expect(value(toPostmanAuth('oauth2', oauth2), 'clientSecret')).toBe('')
    expect(JSON.stringify([toPostmanAuth('bearer', bearer), toPostmanAuth('basic', basic), toPostmanAuth('bearer', custom), toPostmanAuth('oauth2', oauth2)]))
      .not.toMatch(/LITERALTOKEN777|hunter2|sekret-1/)

    expect(value(toPostmanAuth('bearer', bearer, true), 'token')).toBe('LITERALTOKEN777')
    expect(value(toPostmanAuth('basic', basic, true), 'password')).toBe('hunter2')
    expect(value(toPostmanAuth('bearer', custom, true), 'value')).toBe('Token LITERALTOKEN777')
    expect(value(toPostmanAuth('oauth2', oauth2, true), 'clientSecret')).toBe('sekret-1')
  })

  it('keeps {{variable}} references as they are, with credentials off', () => {
    expect(value(toPostmanAuth('bearer', { type: 'bearer', token: '{{t}}' }), 'token')).toBe('{{t}}')
    expect(value(toPostmanAuth('bearer', { type: 'bearer', token: '{{t}}', scheme: 'Token' }), 'value')).toBe('Token {{t}}')
    expect(value(toPostmanAuth('basic', { type: 'basic', username: '{{u}}', password: '{{p}}' }), 'password')).toBe('{{p}}')
    expect(value(toPostmanAuth('oauth2', { type: 'oauth2', client_secret: '{{cs}}' }), 'clientSecret')).toBe('{{cs}}')
  })

  it('masks a token that mixes a literal with a reference', () => {
    expect(value(toPostmanAuth('bearer', { type: 'bearer', token: 'abc{{t}}' }), 'token')).toBe('')
  })

  it('writes literals through the collection only when both export boxes are ticked, endpoint and project default alike', () => {
    const src = source({
      endpoints: [endpoint('e', { auth_type: 'bearer', auth_config: { type: 'bearer', token: 'LITERALTOKEN777' } })],
      project: project({ default_auth_type: 'bearer', default_auth_config: { type: 'bearer', token: 'DEFAULTTOKEN555' } }),
    })
    for (const options of [{ includeVariableValues: false }, { includeVariableValues: true }, { includeVariableValues: false, includeCredentialValues: true }]) {
      expect(JSON.stringify(buildPostmanCollection(src, options))).not.toMatch(/LITERALTOKEN777|DEFAULTTOKEN555/)
    }
    const clear = JSON.stringify(buildPostmanCollection(src, { includeVariableValues: true, includeCredentialValues: true }))
    expect(clear).toContain('LITERALTOKEN777')
    expect(clear).toContain('DEFAULTTOKEN555')
  })
})

describe('toPostmanAuth — oauth2', () => {
  it('writes the Client Credentials keys, the secret as stored when credentials are asked for, and the token variable as tokenName', () => {
    expect(toPostmanAuth('oauth2', {
      type: 'oauth2', token_url: 'https://auth.test/token', client_id: 'app', client_secret: 'literal', scope: 'read',
    }, true)).toEqual({
      type: 'oauth2',
      oauth2: [
        { key: 'grant_type', value: 'client_credentials', type: 'string' },
        { key: 'accessTokenUrl', value: 'https://auth.test/token', type: 'string' },
        { key: 'clientId', value: 'app', type: 'string' },
        { key: 'clientSecret', value: 'literal', type: 'string' },
        { key: 'client_authentication', value: 'header', type: 'string' },
        { key: 'headerPrefix', value: 'Bearer', type: 'string' },
        { key: 'addTokenTo', value: 'header', type: 'string' },
        { key: 'tokenName', value: 'oauth2_access_token', type: 'string' },
        { key: 'scope', value: 'read', type: 'string' },
      ],
    })
  })
})

describe('toPostmanAuth — oauth2 Authorization Code', () => {
  it('writes the PKCE grant with its auth URL and S256', () => {
    const exported = toPostmanAuth('oauth2', {
      type: 'oauth2', grant_type: 'authorization_code', auth_url: '{{idp}}/authorize', token_url: '{{idp}}/token', client_id: 'spa',
    })
    expect(exported?.oauth2?.slice(0, 5)).toEqual([
      { key: 'grant_type', value: 'authorization_code_with_pkce', type: 'string' },
      { key: 'authUrl', value: '{{idp}}/authorize', type: 'string' },
      { key: 'challengeAlgorithm', value: 'S256', type: 'string' },
      { key: 'accessTokenUrl', value: '{{idp}}/token', type: 'string' },
      { key: 'clientId', value: 'spa', type: 'string' },
    ])
  })
})

describe('buildPostmanEnvironments', () => {
  const environments = [
    environment('Staging', { apiHost: 'https://staging.example.com', accessToken: 'tok', baseUrl: 'https://stale', empty: null }),
    environment('Production', {}),
  ]

  it('writes one environment file per environment, credential-looking keys typed secret and blank unless asked for', () => {
    const files = buildPostmanEnvironments(source({ environments }), { includeVariableValues: true })
    expect(files).toEqual([
      {
        name: 'Staging',
        values: [
          { key: 'apiHost', value: 'https://staging.example.com', type: 'default', enabled: true },
          { key: 'accessToken', value: '', type: 'secret', enabled: true },
          { key: 'empty', value: '', type: 'default', enabled: true },
        ],
        _postman_variable_scope: 'environment',
      },
      { name: 'Production', values: [], _postman_variable_scope: 'environment' },
    ])
    const withCredentials = buildPostmanEnvironments(source({ environments }), { includeVariableValues: true, includeCredentialValues: true })
    expect(withCredentials[0].values[1]).toEqual({ key: 'accessToken', value: 'tok', type: 'secret', enabled: true })
  })

  it('follows the Secret switch over the name: a switched-on key is blank and typed secret, a switched-off one is written as is', () => {
    const switched: PostmanExportEnvironment[] = [{
      name: 'Staging',
      variables: [
        { key: 'pin', value: '4821', is_secret: true },
        { key: 'authorId', value: '42', is_secret: false },
        { key: 'accessToken', value: 'tok', is_secret: null },
      ],
    }]
    const files = buildPostmanEnvironments(source({ environments: switched }), { includeVariableValues: true })
    expect(files[0].values).toEqual([
      { key: 'pin', value: '', type: 'secret', enabled: true },
      { key: 'authorId', value: '42', type: 'default', enabled: true },
      { key: 'accessToken', value: '', type: 'secret', enabled: true },
    ])
    const withCredentials = buildPostmanEnvironments(source({ environments: switched }), { includeVariableValues: true, includeCredentialValues: true })
    expect(withCredentials[0].values[0]).toEqual({ key: 'pin', value: '4821', type: 'secret', enabled: true })
  })

  it('leaves a switched-on project variable out of the collection values unless credentials are asked for', () => {
    const vars = [{ ...variable('pin', '4821'), is_secret: true }, { ...variable('authorId', '42'), is_secret: false }]
    const col = buildPostmanCollection(source({ variables: vars }), { includeVariableValues: true })
    expect(col.variable).toContainEqual({ key: 'pin', value: '' })
    expect(col.variable).toContainEqual({ key: 'authorId', value: '42' })
  })

  it('writes every value empty by default', () => {
    const [staging] = buildPostmanEnvironments(source({ environments }), NO_VALUES)
    expect(staging.values.map((v) => v.value)).toEqual(['', '', ''])
  })

  it("always writes the host a {{apiHost}} Base URL needs, unless its name looks like a credential", () => {
    const hosted = source({
      project: project({ base_url: 'https://{{apiHost}}/{{authKey}}' }),
      environments: [environment('Staging', { apiHost: 'staging.example.com', authKey: 'k', other: 'x' })],
    })
    const [staging] = buildPostmanEnvironments(hosted, NO_VALUES)
    expect(staging.values.map((v) => [v.key, v.value])).toEqual([['apiHost', 'staging.example.com'], ['authKey', ''], ['other', '']])
    // The collection gets it too when every environment shares it.
    expect(buildPostmanCollection(hosted, NO_VALUES).variable).toContainEqual({ key: 'apiHost', value: 'staging.example.com' })
  })

  it('drops user:password@ from a Base URL variable unless credentials are included', () => {
    const hosted = source({
      project: project({ base_url: '{{apiHost}}' }),
      environments: [environment('Staging', { apiHost: 'https://ann:s3cret@staging.example.com/api' })],
    })
    const host = (options: { includeVariableValues: boolean; includeCredentialValues?: boolean }) =>
      buildPostmanEnvironments(hosted, options)[0].values[0].value
    expect(host(NO_VALUES)).toBe('https://staging.example.com/api')
    expect(host({ includeVariableValues: true })).toBe('https://staging.example.com/api')
    expect(buildPostmanCollection(hosted, NO_VALUES).variable).toContainEqual({ key: 'apiHost', value: 'https://staging.example.com/api' })
    expect(host({ includeVariableValues: true, includeCredentialValues: true })).toBe('https://ann:s3cret@staging.example.com/api')
  })

  it("names the file the way Postman does", () => {
    expect(postmanEnvironmentFileName('Staging')).toBe('Staging.postman_environment.json')
    expect(postmanEnvironmentFileName('a/b')).toBe('a b.postman_environment.json')
    expect(postmanEnvironmentFileName(' ? ')).toBe('environment.postman_environment.json')
  })
})

describe('postmanCollectionFileName', () => {
  it("uses Postman's naming and strips characters a file name can't hold", () => {
    expect(postmanCollectionFileName('Shop API')).toBe('Shop API.postman_collection.json')
    expect(postmanCollectionFileName('a/b:c')).toBe('a b c.postman_collection.json')
    expect(postmanCollectionFileName('///')).toBe('collection.postman_collection.json')
  })
})

// ── Round trip: export → import ───────────────────────────────────────────────

describe('round trip through the Postman importer', () => {
  const bearer: AuthConfig = { type: 'bearer', token: '{{adminToken}}' }
  const basic: AuthConfig = { type: 'basic', username: '{{user}}', password: '{{pass}}' }
  const headerKey: AuthConfig = { type: 'api_key', keyVariable: '{{apiKey}}', keyLocation: 'header', keyHeader: 'X-Key' }
  const queryKey: AuthConfig = { type: 'api_key', keyVariable: '{{apiKey}}', keyLocation: 'query', keyParamName: 'key' }
  const oauth2Variable: AuthConfig = {
    type: 'oauth2', grant_type: 'client_credentials', token_url: '{{authHost}}/oauth/token', client_id: 'svc',
    client_secret: '{{clientSecret}}', client_auth: 'body', scope: 'read write', token_variable: 'svc_token',
  }
  const oauth2AuthCode: AuthConfig = {
    type: 'oauth2', grant_type: 'authorization_code', auth_url: '{{authHost}}/authorize', token_url: '{{authHost}}/oauth/token',
    client_id: 'spa', client_auth: 'body', scope: 'openid profile', token_variable: 'user_token',
  }
  const oauth2Literal: AuthConfig = {
    type: 'oauth2', grant_type: 'client_credentials', token_url: 'https://auth.example.com/token', client_id: 'app',
    client_secret: 'literal-secret', client_auth: 'basic', scheme: 'Token',
  }

  const rich = source({
    folders: [folder('f-users', 'Users', null, 0), folder('f-admin', 'Admin', 'f-users', 0), folder('f-misc', 'Misc', null, 1)],
    endpoints: [
      endpoint('list', {
        name: 'List users',
        folder_id: 'f-users',
        path: '/api/users',
        description: 'Paginated',
        query_params: [{ key: 'page', value: '1', enabled: true }, { key: 'debug', value: 'true', enabled: false }],
        headers: [{ key: 'X-Tenant', value: '{{tenant}}', enabled: true }, { key: 'X-Trace', value: '1', enabled: false }],
      }),
      endpoint('show', { name: 'Show user', folder_id: 'f-users', order: 1, path: '/users/:id', path_params: { id: '42' }, auth_type: 'none' }),
      endpoint('create', { name: 'Create user', folder_id: 'f-admin', method: 'POST', path: '/users', auth_type: 'bearer', auth_config: bearer, body_mode: 'form', body: '{\n  "name": "Ann",\n  "tags": [\n    "a"\n  ]\n}' }),
      endpoint('login', { name: 'Login', folder_id: 'f-misc', method: 'POST', path: '/login', auth_type: 'basic', auth_config: basic, body_mode: 'urlencoded', body: 'grant=password&scope=read%20write' }),
      endpoint('keyh', { name: 'Header key', folder_id: 'f-misc', order: 1, path: '/h', auth_type: 'api_key', auth_config: headerKey }),
      endpoint('keyq', { name: 'Query key', folder_id: 'f-misc', order: 2, path: '/q', auth_type: 'api_key', auth_config: queryKey }),
      endpoint('oauthv', { name: 'OAuth2 variable secret', folder_id: 'f-misc', order: 3, path: '/o1', auth_type: 'oauth2', auth_config: oauth2Variable }),
      endpoint('oauthl', { name: 'OAuth2 literal secret', folder_id: 'f-misc', order: 4, path: '/o2', auth_type: 'oauth2', auth_config: oauth2Literal }),
      endpoint('oauthc', { name: 'OAuth2 authorization code', folder_id: 'f-misc', order: 5, path: '/o3', auth_type: 'oauth2', auth_config: oauth2AuthCode }),
      endpoint('ping', { name: 'Ping', path: 'https://status.example.org/ping' }),
    ],
    examplesByEndpoint: {
      create: [example('Created', {
        response_status_code: 201,
        response_body: { id: 'u1', name: 'Ann' },
        request_method: 'POST',
        request_url: 'https://api.example.com/users?notify=1',
        request_headers: { 'X-Tenant': 'acme' },
        request_query_params: { notify: '1' },
        request_body: { name: 'Ann' },
      })],
    },
    variables: [variable('tenant', 'acme'), variable('apiKey', 'k-123')],
  })
  const withCredentials = { includeVariableValues: true, includeCredentialValues: true }

  let folderSeq = 0
  beforeEach(() => {
    vi.clearAllMocks()
    folderSeq = 0
    vi.mocked(createProject).mockResolvedValue(project({ id: 'new-project' }))
    vi.mocked(createFolder).mockImplementation(async (_projectId, payload) => folder(`api-f${++folderSeq}`, payload.name, payload.parent_id ?? null))
    vi.mocked(createEndpoint).mockImplementation(async (_projectId, payload) => endpoint(`api-${payload.name}`))
    vi.mocked(createDTO).mockResolvedValue({ id: 'dto' } as Awaited<ReturnType<typeof createDTO>>)
    vi.mocked(createExample).mockResolvedValue(example('x'))
    vi.mocked(createProjectVariable).mockResolvedValue(variable('x', null))
    vi.mocked(listProjectVariables).mockResolvedValue([])
    // A new project starts with its seeded environments, which take the requests' {{placeholders}}.
    vi.mocked(listEnvironments).mockResolvedValue([
      { id: 'env-dev', project_id: 'new-project', name: 'development', is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' },
    ])
    vi.mocked(listEnvironmentVariables).mockResolvedValue([])
    vi.mocked(listGlobalVariables).mockResolvedValue([])
  })

  async function roundTrip(options: { includeVariableValues: boolean; includeCredentialValues?: boolean } = withCredentials) {
    // Through JSON text, exactly as a downloaded file would be read back.
    const file = JSON.parse(JSON.stringify(buildPostmanCollection(rich, options))) as unknown
    const plan = buildImportPlan(file, null)
    await executeImport(plan, { mode: 'new', name: 'Shop API' }, () => {})
    return plan
  }

  it('imports without auth warnings and recreates the project Base URL and Default Auth', async () => {
    const plan = await roundTrip()
    expect(plan.changes.filter((c) => c.what.includes(' auth imports as '))).toEqual([])
    expect(createProject).toHaveBeenCalledWith({
      name: 'Shop API',
      description: 'Storefront endpoints',
      base_url: 'https://api.example.com',
      default_auth_type: 'bearer',
      default_auth_config: { type: 'bearer', token: '{{token}}' },
    })
  })

  it('recreates the same folder tree', async () => {
    await roundTrip()
    const created = vi.mocked(createFolder).mock.calls.map(([, payload]) => payload)
    const users = created.findIndex((f) => f.name === 'Users') + 1
    expect(created).toEqual(expect.arrayContaining([
      { name: 'Users', parent_id: null, order: 0 },
      { name: 'Misc', parent_id: null, order: 1 },
      { name: 'Admin', parent_id: `api-f${users}`, order: 0 },
    ]))
    expect(created).toHaveLength(3)
  })

  it('recreates every endpoint with the same request and auth, every auth type included', async () => {
    await roundTrip()
    const byName = Object.fromEntries(vi.mocked(createEndpoint).mock.calls.map(([, payload]) => [payload.name, payload]))
    expect(Object.keys(byName)).toHaveLength(rich.endpoints.length)

    for (const original of rich.endpoints) {
      const imported = byName[original.name!]
      const expectedBody = original.method === 'GET' ? null : original.body
      expect(imported, original.name!).toMatchObject({
        method: original.method,
        path: original.path,
        description: original.description,
        auth_type: original.auth_type,
        auth_config: original.auth_config,
        query_params: original.query_params,
        headers: original.headers,
        path_params: original.path_params,
        body: expectedBody,
      })
    }

    // A JSON object body comes back in Form; URL-encoded keeps its mode.
    expect(byName['Create user'].body_mode).toBe('form')
    expect(byName['Login'].body_mode).toBe('urlencoded')
  })

  it('brings a Form body back as the same JSON, in Form mode', async () => {
    const formSource = source({
      endpoints: [endpoint('form', { name: 'Form', method: 'POST', body_mode: 'form', body: '{\n  "name": "Ann"\n}' })],
    })
    const plan = buildImportPlan(JSON.parse(JSON.stringify(buildPostmanCollection(formSource, NO_VALUES))), null)
    expect(plan.endpoints[0]).toMatchObject({ body: '{\n  "name": "Ann"\n}', bodyMode: 'form' })
  })

  it('recreates examples', async () => {
    await roundTrip()
    expect(createExample).toHaveBeenCalledTimes(1)
    expect(createExample).toHaveBeenCalledWith('api-Create user', {
      name: 'Created',
      response_status_code: 201,
      response_body: { id: 'u1', name: 'Ann' },
      request_method: 'POST',
      request_url: 'https://api.example.com/users?notify=1',
      request_headers: { 'X-Tenant': 'acme' },
      request_query_params: { notify: '1' },
      request_body: { name: 'Ann' },
      response_headers: { 'Content-Type': 'application/json' },
      response_body_text: null,
      order: 0,
    })
  })

  it('brings a text example back with its response headers', async () => {
    const textSource = source({
      endpoints: [endpoint('csv', { name: 'Export' })],
      examplesByEndpoint: { csv: [example('CSV', { response_headers: { 'Content-Type': 'text/csv' }, response_body_text: 'id,name\n1,Ann' })] },
    })
    const plan = buildImportPlan(JSON.parse(JSON.stringify(buildPostmanCollection(textSource, NO_VALUES))), null)
    expect(plan.endpoints[0].examples[0]).toMatchObject({
      responseBody: null,
      responseBodyText: 'id,name\n1,Ann',
      responseHeaders: { 'Content-Type': 'text/csv' },
    })
  })

  it('never brings a literal secret back through export then import, even from an example stored with one', async () => {
    const leaky = source({
      endpoints: [endpoint('lit', { name: 'Literal', method: 'POST', path: '/lit', auth_type: 'bearer', auth_config: { type: 'bearer', token: 'LITERALTOKEN777' } })],
      examplesByEndpoint: {
        lit: [example('Old', { request_method: 'POST', request_url: '/lit', request_headers: { Authorization: 'Bearer LEGACYEXAMPLE555' }, request_body: { password: 'hunter2hunter2' } })],
      },
    })
    const file = JSON.parse(JSON.stringify(buildPostmanCollection(leaky, { includeVariableValues: false }))) as unknown
    expect(JSON.stringify(file)).not.toContain('LITERALTOKEN777')
    await executeImport(buildImportPlan(file, null), { mode: 'new', name: 'Shop API' }, () => {})
    expect(JSON.stringify([vi.mocked(createEndpoint).mock.calls, vi.mocked(createExample).mock.calls]))
      .not.toMatch(/LITERALTOKEN777|LEGACYEXAMPLE555|hunter2hunter2/)
  })

  it('recreates the collection variables in the new project\'s environment, with or without their values', async () => {
    await roundTrip(withCredentials)
    expect(createProjectVariable).not.toHaveBeenCalled()
    expect(vi.mocked(createEnvironmentVariable).mock.calls.slice(0, 2)).toEqual([
      ['env-dev', { key: 'tenant', value: 'acme' }],
      ['env-dev', { key: 'apiKey', value: 'k-123' }],
    ])

    vi.mocked(createEnvironmentVariable).mockClear()
    await roundTrip({ includeVariableValues: false })
    expect(vi.mocked(createEnvironmentVariable).mock.calls.slice(0, 2)).toEqual([
      ['env-dev', { key: 'tenant', value: '' }],
      ['env-dev', { key: 'apiKey', value: '' }],
    ])
  })

  it('brings environment variable names back as variables of every environment', async () => {
    const file = JSON.parse(JSON.stringify(buildPostmanCollection(
      source({ variables: [variable('tenant', 'acme')], environments: [environment('dev', { token: 't0k3n' })] }),
      { includeVariableValues: true },
    ))) as unknown
    await executeImport(buildImportPlan(file, null), { mode: 'new', name: 'Shop API' }, () => {})
    // (The placeholder step that follows reads back a stub, so only the collection's own count.)
    expect(vi.mocked(createEnvironmentVariable).mock.calls.slice(0, 2)).toEqual([
      ['env-dev', { key: 'tenant', value: 'acme' }],
      ['env-dev', { key: 'token', value: '' }],
    ])
  })

  it('brings each environment back from its environment file, credentials as secrets, the host following it (UX-export-roundtrip)', () => {
    const exported = source({
      project: project({ base_url: '{{apiHost}}' }),
      endpoints: [endpoint('books', { path: '/{{apiVersion}}/books' })],
      environments: [
        environment('Staging', { apiHost: 'https://staging.example.com', apiVersion: 'v2', accessToken: 'tok' }),
        environment('Production', { apiHost: 'https://example.com', apiVersion: 'v2', accessToken: null }),
      ],
    })
    const options = { includeVariableValues: true, includeCredentialValues: true }
    const files = JSON.parse(JSON.stringify([buildPostmanCollection(exported, options), ...buildPostmanEnvironments(exported, options)])) as unknown[]
    const plan = buildImportPlan(files[0], files.slice(1))
    expect(plan.baseUrl).toBe('{{apiHost}}')
    expect(plan.endpoints[0].path).toBe('/{{apiVersion}}/books')
    expect(plan.collectionVariables).toContainEqual({ key: 'apiVersion', value: 'v2' })
    expect(plan.environments).toEqual([
      { name: 'Staging', variables: [{ key: 'apiHost', value: 'https://staging.example.com' }, { key: 'apiVersion', value: 'v2' }, { key: 'accessToken', value: 'tok', secret: true }] },
      { name: 'Production', variables: [{ key: 'apiHost', value: 'https://example.com' }, { key: 'apiVersion', value: 'v2' }, { key: 'accessToken', value: '', secret: true }] },
    ])
  })

  it('brings a form-data body back as form-data, and the collection description back as the Description', () => {
    const exported = source({
      endpoints: [endpoint('upload', {
        name: 'Upload cover', method: 'POST', body_mode: 'urlencoded', body: 'title=Cover',
        headers: [{ key: 'Content-Type', value: 'multipart/form-data', enabled: false }],
      })],
    })
    const plan = buildImportPlan(JSON.parse(JSON.stringify(buildPostmanCollection(exported, NO_VALUES))), null)
    expect(plan.collectionDescription).toBe('Storefront endpoints')
    expect(plan.endpoints[0]).toMatchObject({
      body: 'title=Cover',
      bodyMode: 'urlencoded',
      headers: [{ key: 'Content-Type', value: 'multipart/form-data', enabled: false }],
    })
  })

  it('sends a Postman form-data body with no Content-Type header back out as form-data (UX-export-roundtrip)', () => {
    const postman = {
      info: { name: 'Books', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      item: [{
        name: 'Upload cover',
        request: { method: 'POST', url: { raw: '/books/1/cover' }, body: { mode: 'formdata', formdata: [{ key: 'caption', value: 'First edition', type: 'text' }] } },
      }],
    }
    const imported = buildImportPlan(postman, null).endpoints[0]
    expect(imported.headers).toEqual([{ key: 'Content-Type', value: 'multipart/form-data', enabled: false }])
    const exported = buildPostmanCollection(source({
      endpoints: [endpoint('upload', { method: 'POST', path: imported.path, body: imported.body, body_mode: imported.bodyMode, headers: imported.headers })],
    }), NO_VALUES)
    expect(requestItem(exported.item[0]).request.body).toEqual({ mode: 'formdata', formdata: [{ key: 'caption', value: 'First edition', type: 'text' }] })
  })

  it('sends an imported form-data body with a file back out with its File row, by name', () => {
    const formdata = [
      { key: 'cover', type: 'file', src: '/tmp/dune.png' },
      { key: 'caption', value: 'Dune', type: 'text', disabled: true },
    ]
    const postman = {
      info: { name: 'Books', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      item: [{ name: 'Upload cover', request: { method: 'POST', url: { raw: '/books/1/cover' }, body: { mode: 'formdata', formdata } } }],
    }
    const imported = buildImportPlan(postman, null).endpoints[0]
    const exported = buildPostmanCollection(source({
      endpoints: [endpoint('upload', { method: 'POST', path: imported.path, body: imported.body, body_mode: imported.bodyMode, headers: imported.headers })],
    }), NO_VALUES)
    expect(requestItem(exported.item[0]).request.body).toEqual({ mode: 'formdata', formdata: [{ ...formdata[0], src: 'dune.png' }, formdata[1]] })
  })

  it('keeps a templated Base URL', async () => {
    const templated = source({ project: project({ base_url: 'https://{{host}}/v2' }), endpoints: [endpoint('e1', { path: '/items' })] })
    const plan = buildImportPlan(JSON.parse(JSON.stringify(buildPostmanCollection(templated, NO_VALUES))), null)
    expect(plan.baseUrl).toBe('https://{{host}}/v2')
    expect(plan.endpoints[0].path).toBe('/items')
  })
})
