import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { EnvironmentVariable } from '@/types/variable'
import { ApiError } from '@/lib/api'
import {
  detectFileType,
  buildImportPlan,
  planCounts,
  executeImport,
  allEndpointIds,
  filterImportPlan,
  planPlaceholderNames,
  IMPORT_CHANGE_TEXT,
  apiPrefixChangeText,
  collectionAuthChanges,
  collectionDescriptionChanges,
  authChangeText,
  methodChangeText,
} from './importPostman'

// ── API mocks ─────────────────────────────────────────────────────────────────

vi.mock('@/features/projects/api', () => ({
  createProject: vi.fn(),
  listProjects: vi.fn(async () => []),
  updateProject: vi.fn(async () => ({})),
}))
vi.mock('@/features/folders/api', () => ({
  createFolder: vi.fn(),
  listFolders: vi.fn(),
}))
vi.mock('@/features/endpoints/api', () => ({
  createEndpoint: vi.fn(),
  listEndpoints: vi.fn(),
  updateEndpoint: vi.fn(),
}))
vi.mock('@/features/dtos/api', () => ({
  createDTO: vi.fn(),
}))
vi.mock('@/features/resources/api', () => ({
  createResource: vi.fn(),
}))
vi.mock('@/features/fields/api', () => ({
  createBatchFieldsForDTO: vi.fn(),
  createBatchFieldsForResource: vi.fn(),
})  )
vi.mock('@/features/examples/api', () => ({
  createExample: vi.fn(),
}))
vi.mock('@/features/variables/api', () => ({
  activateEnvironment: vi.fn(async () => ({})),
  createEnvironment: vi.fn(),
  createEnvironmentVariable: vi.fn(),
  createGlobalVariable: vi.fn(),
  createProjectVariable: vi.fn(),
  createVariableOverride: vi.fn(),
  deleteEnvironment: vi.fn(async () => undefined),
  listProjectVariables: vi.fn(),
  listEnvironments: vi.fn(),
  listEnvironmentVariables: vi.fn(),
  listGlobalVariables: vi.fn(),
  listVariableOverrides: vi.fn(async () => []),
  updateEnvironmentVariable: vi.fn(),
  updateGlobalVariable: vi.fn(),
  updateVariableOverride: vi.fn(),
}))

import { createProject, listProjects, updateProject } from '@/features/projects/api'
import { createFolder, listFolders } from '@/features/folders/api'
import { createEndpoint, listEndpoints, updateEndpoint } from '@/features/endpoints/api'
import { createDTO } from '@/features/dtos/api'
import { createResource } from '@/features/resources/api'
import { createBatchFieldsForDTO, createBatchFieldsForResource } from '@/features/fields/api'
import { createExample } from '@/features/examples/api'
import {
  activateEnvironment,
  createEnvironment,
  createEnvironmentVariable,
  createGlobalVariable,
  createProjectVariable,
  createVariableOverride,
  deleteEnvironment,
  listProjectVariables,
  listEnvironments,
  listEnvironmentVariables,
  listGlobalVariables,
  listVariableOverrides,
  updateEnvironmentVariable,
  updateGlobalVariable,
  updateVariableOverride,
} from '@/features/variables/api'
import type { VariableOverride } from '@/types/variable'
import type { ImportPlan } from './importPostman'

/** The requests whose auth Postboy can't represent, as `[request name, report line]`. */
function unsupportedAuth(plan: ImportPlan): string[][] {
  return plan.changes
    .filter((c) => c.group === 'changed' && c.what.includes(' auth imports as Inherit from Project'))
    .map((c) => [c.subject, c.what])
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const V21_SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'

function makeCollection(overrides: Record<string, unknown> = {}) {
  return {
    info: { name: 'My API', schema: V21_SCHEMA },
    item: [],
    ...overrides,
  }
}

function makeEnvFile(name: string, values: Array<{ key: string; value: string; enabled?: boolean; type?: string }>) {
  return { name, values }
}

const PROJ_ID = 'proj-001'
const FOLDER_ID = 'fold-001'
const EP_ID = 'ep-001'
const DTO_ID = 'dto-001'
const RESOURCE_ID = 'res-001'
const ENV_ID = 'env-001'

// ── detectFileType ────────────────────────────────────────────────────────────

describe('detectFileType', () => {
  it('returns "collection" when info.schema is present', () => {
    expect(detectFileType({ info: { schema: V21_SCHEMA } })).toBe('collection')
  })

  it('returns "environment" when values is an array', () => {
    expect(detectFileType({ values: [] })).toBe('environment')
    expect(detectFileType({ values: [], _postman_variable_scope: 'environment' })).toBe('environment')
  })

  it('returns "globals" for a globals export, which has the same values array', () => {
    expect(detectFileType({ values: [], _postman_variable_scope: 'globals' })).toBe('globals')
  })

  it('returns "unknown" for plain objects with no recognised shape', () => {
    expect(detectFileType({ foo: 'bar' })).toBe('unknown')
  })

  it('returns "unknown" for null', () => {
    expect(detectFileType(null)).toBe('unknown')
  })

  it('returns "unknown" for arrays', () => {
    expect(detectFileType([])).toBe('unknown')
  })

  it('returns "unknown" for primitives', () => {
    expect(detectFileType('string')).toBe('unknown')
    expect(detectFileType(42)).toBe('unknown')
  })
})

// ── buildImportPlan ───────────────────────────────────────────────────────────

/** A schema v2.1 collection of one request, for the shapes v2.0 never wrote. */
function v21Request(request: unknown, item: Record<string, unknown> = {}) {
  return makeCollection({ item: [{ name: 'Create order', request, ...item }] })
}

describe('buildImportPlan — Postman v2.1 shapes (UX-postman-v21-import-required)', () => {
  it('imports a url object with no raw from its host and path segments', () => {
    const plan = buildImportPlan(v21Request({ method: 'GET', url: { host: ['{{baseUrl}}'], path: ['orders', ':id'] } }), null)
    expect(plan.endpoints[0].path).toBe('/orders/:id')
  })

  it('reads path segments written as { type, value } objects, or as one string', () => {
    const objects = buildImportPlan(v21Request({ method: 'GET', url: { path: [{ type: 'any', value: 'orders' }, 'items'] } }), null)
    expect(objects.endpoints[0].path).toBe('/orders/items')
    const text = buildImportPlan(v21Request({ method: 'GET', url: { path: 'orders/items' } }), null)
    expect(text.endpoints[0].path).toBe('/orders/items')
  })

  it('imports a url object whose raw is empty as the root, not as an empty path', () => {
    for (const url of [{ raw: '' }, { raw: '   ' }, { raw: null }, { host: ['{{baseUrl}}'] }, '', {}]) {
      expect(buildImportPlan(v21Request({ method: 'GET', url }), null).endpoints[0].path).toBe('/')
    }
  })

  it('imports a raw url that is only a query string as the root with its query rows', () => {
    const plan = buildImportPlan(v21Request({ method: 'GET', url: { raw: '?page=1', query: [{ key: 'page', value: '1' }] } }), null)
    expect(plan.endpoints[0].path).toBe('/')
    expect(plan.endpoints[0].queryParams).toEqual([{ key: 'page', value: '1', enabled: true }])
  })

  it('maps typed auth arrays on the request, as v2.1 writes them', () => {
    const plan = buildImportPlan(v21Request({
      method: 'GET',
      url: { raw: '/orders' },
      auth: { type: 'bearer', bearer: [{ key: 'token', value: 'abc', type: 'string' }] },
    }), null)
    expect(plan.endpoints[0].authType).toBe('bearer')
    expect(plan.endpoints[0].authConfig).toEqual({ type: 'bearer', token: 'abc' })
  })

  it('imports typed auth arrays with no value as inherit, without failing', () => {
    const plan = buildImportPlan(v21Request({ method: 'GET', url: { raw: '/orders' }, auth: { type: 'bearer', bearer: [] } }), null)
    expect(plan.endpoints[0].authType).toBe('inherit')
  })

  it('imports a body with v2.1 options and keeps the raw JSON', () => {
    const plan = buildImportPlan(v21Request({
      method: 'POST',
      url: { raw: '/orders' },
      body: { mode: 'raw', raw: '{"qty":2}', options: { raw: { language: 'json' } } },
    }), null)
    expect(plan.endpoints[0].body).toContain('"qty"')
    expect(plan.endpoints[0].bodyMode).toBe('form')
    expect(plan.endpoints[0].dtoFields).toEqual([{ name: 'qty', type: 'integer' }])
  })

  it('imports a saved response with an empty name as an example called "Example"', () => {
    const plan = buildImportPlan(v21Request({ method: 'GET', url: { raw: '/orders' } }, { response: [{ name: '', code: 200, body: '{"a":1}' }] }), null)
    expect(plan.endpoints[0].examples[0].name).toBe('Example')
  })

  it('leaves a field with an empty name out of the body and response fields', () => {
    const plan = buildImportPlan(v21Request(
      { method: 'POST', url: { raw: '/orders' }, body: { mode: 'raw', raw: '{"":1,"qty":2}' } },
      { response: [{ name: 'ok', code: 200, body: '{"":1,"id":2}' }] },
    ), null)
    expect(plan.endpoints[0].dtoFields.map((f) => f.name)).toEqual(['qty'])
    expect(plan.endpoints[0].resourceFields.map((f) => f.name)).toEqual(['id'])
  })
})

describe('buildImportPlan', () => {
  it('accepts v2.0 schema collections without throwing', () => {
    const col = { info: { name: 'Old', schema: 'v2.0' }, item: [] }
    expect(() => buildImportPlan(col, null)).not.toThrow()
  })

  it('throws for an unrecognised schema and includes the detected value in the message', () => {
    const col = { info: { name: 'Old', schema: 'unsupported-v99' }, item: [] }
    expect(() => buildImportPlan(col, null)).toThrow(/Unsupported collection schema/)
  })

  it('returns correct collection name', () => {
    const plan = buildImportPlan(makeCollection(), null)
    expect(plan.collectionName).toBe('My API')
  })

  it('produces no folders and no endpoints for empty item array', () => {
    const plan = buildImportPlan(makeCollection(), null)
    expect(plan.folders).toHaveLength(0)
    expect(plan.endpoints).toHaveLength(0)
  })

  it('extracts a flat endpoint at root level', () => {
    const col = makeCollection({
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: '/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints).toHaveLength(1)
    expect(plan.endpoints[0]).toMatchObject({ name: 'Get Users', method: 'GET', path: '/users' })
  })

  it('normalises unknown HTTP methods to GET', () => {
    const col = makeCollection({
      item: [{ name: 'Ep', request: { method: 'TRACE', url: { raw: '/x' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].method).toBe('GET')
  })

  it("sets authType='bearer' only when a real bearer token value is present", () => {
    const col = makeCollection({
      item: [{
        name: 'Secure',
        request: { method: 'GET', url: { raw: '/secure' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] } },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authType).toBe('bearer')
  })

  it("sets authType='inherit' when a bearer auth block carries no token value to preserve", () => {
    const col = makeCollection({
      item: [{ name: 'Secure', request: { method: 'GET', url: { raw: '/secure' }, auth: { type: 'bearer' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authType).toBe('inherit')
  })

  it("sets authType='inherit' when auth is absent — follows the Project's own default auth", () => {
    const col = makeCollection({
      item: [{ name: 'Public', request: { method: 'GET', url: { raw: '/pub' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authType).toBe('inherit')
  })

  it('reports an unsupported auth type that falls back to inherit as changed', () => {
    const col = makeCollection({
      item: [{ name: 'Legacy', request: { method: 'GET', url: { raw: '/legacy' }, auth: { type: 'digest' } } }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('inherit')
    expect(authChanges).toEqual([['Legacy', authChangeText('digest')]])
  })

  it('reports each unsupported-auth request', () => {
    const col = makeCollection({
      item: [
        { name: 'Digest Req', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'digest' } } },
        { name: 'OAuth Req', request: { method: 'GET', url: { raw: '/b' }, auth: { type: 'oauth2', oauth2: [{ key: 'grant_type', value: 'implicit' }] } } },
        { name: 'Bearer Req', request: { method: 'GET', url: { raw: '/c' }, auth: { type: 'bearer' } } },
      ],
    })
    const authChanges = unsupportedAuth(buildImportPlan(col, null))
    expect(authChanges).toHaveLength(2)
    expect(authChanges.map(([name]) => name)).toEqual(['Digest Req', 'OAuth Req'])
  })

  it('maps an OAuth 2.0 Client Credentials block onto the endpoint, secret kept as written', () => {
    const col = makeCollection({
      item: [{
        name: 'Token',
        request: {
          method: 'GET',
          url: { raw: '/a' },
          auth: {
            type: 'oauth2',
            oauth2: [
              { key: 'grant_type', value: 'client_credentials' },
              { key: 'accessTokenUrl', value: '{{auth}}/token' },
              { key: 'clientId', value: 'app' },
              { key: 'clientSecret', value: 'literal' },
              { key: 'scope', value: 'read' },
              { key: 'client_authentication', value: 'body' },
              { key: 'headerPrefix', value: 'Token' },
              { key: 'tokenName', value: 'svc_token' },
              { key: 'addTokenTo', value: 'header' },
            ],
          },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('oauth2')
    expect(endpoints[0].authConfig).toEqual({
      type: 'oauth2', grant_type: 'client_credentials', token_url: '{{auth}}/token', client_id: 'app',
      client_secret: 'literal', scope: 'read', client_auth: 'body', scheme: 'Token', token_variable: 'svc_token',
    })
    expect(authChanges).toHaveLength(0)
  })

  it("defaults an OAuth 2.0 block's client auth to the Basic header and ignores a tokenName that isn't a variable name", () => {
    const col = makeCollection({
      item: [{
        name: 'Token',
        request: {
          method: 'GET',
          url: { raw: '/a' },
          auth: { type: 'oauth2', oauth2: { grant_type: 'client_credentials', clientId: 'app', tokenName: 'My token', client_authentication: 'header' } },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toEqual({ type: 'oauth2', grant_type: 'client_credentials', client_id: 'app', client_auth: 'basic' })
  })

  it('imports an OAuth 2.0 token sent as a query param, or with no header prefix, as inherit with a warning', () => {
    const col = makeCollection({
      item: [
        { name: 'Query token', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'oauth2', oauth2: [{ key: 'grant_type', value: 'client_credentials' }, { key: 'addTokenTo', value: 'queryParams' }] } } },
        { name: 'Bare token', request: { method: 'GET', url: { raw: '/b' }, auth: { type: 'oauth2', oauth2: [{ key: 'grant_type', value: 'client_credentials' }, { key: 'headerPrefix', value: '' }] } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints.map((e) => e.authType)).toEqual(['inherit', 'inherit'])
    expect(authChanges.map(([name]) => name)).toEqual(['Query token', 'Bare token'])
  })

  it('maps an Authorization Code block, with or without PKCE, onto the PKCE grant', () => {
    const block = (grant: string | null) => ({
      type: 'oauth2',
      oauth2: [
        ...(grant ? [{ key: 'grant_type', value: grant }] : []),
        { key: 'authUrl', value: 'https://idp.test/authorize' },
        { key: 'accessTokenUrl', value: 'https://idp.test/token' },
        { key: 'clientId', value: 'spa' },
        { key: 'scope', value: 'openid' },
        { key: 'client_authentication', value: 'body' },
      ],
    })
    const col = makeCollection({
      item: [
        { name: 'PKCE', request: { method: 'GET', url: { raw: '/a' }, auth: block('authorization_code_with_pkce') } },
        { name: 'Plain code', request: { method: 'GET', url: { raw: '/b' }, auth: block('authorization_code') } },
        { name: 'Postman default', request: { method: 'GET', url: { raw: '/c' }, auth: block(null) } },
      ],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)

    expect(authChanges).toEqual([])
    for (const endpoint of endpoints) {
      expect(endpoint.authType).toBe('oauth2')
      expect(endpoint.authConfig).toEqual({
        type: 'oauth2', grant_type: 'authorization_code', auth_url: 'https://idp.test/authorize',
        token_url: 'https://idp.test/token', client_id: 'spa', scope: 'openid', client_auth: 'body',
      })
    }
  })

  it('imports an OAuth 2.0 block with nothing filled in as inherit, silently', () => {
    const col = makeCollection({ item: [{ name: 'Blank', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'oauth2' } } }] })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('inherit')
    expect(authChanges).toEqual([])
  })

  it('warns about an OAuth 2.0 block holding only a pasted token, which has nowhere to go', () => {
    const col = makeCollection({
      item: [{
        name: 'Pasted token',
        request: {
          method: 'GET',
          url: { raw: '/a' },
          auth: { type: 'oauth2', oauth2: [{ key: 'accessToken', value: 'eyJ.pasted' }, { key: 'tokenType', value: 'Bearer' }, { key: 'addTokenTo', value: 'header' }] },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('inherit')
    expect(authChanges).toEqual([['Pasted token', authChangeText('oauth2')]])
  })

  it('imports other OAuth 2.0 grants as inherit with a warning', () => {
    const col = makeCollection({
      item: [{ name: 'Password grant', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'oauth2', oauth2: [{ key: 'grant_type', value: 'password_credentials' }] } } }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('inherit')
    expect(authChanges).toEqual([['Password grant', authChangeText('oauth2')]])
  })

  it('maps Basic auth onto the endpoint', () => {
    const col = makeCollection({
      item: [{
        name: 'Basic',
        request: {
          method: 'GET',
          url: { raw: '/a' },
          auth: { type: 'basic', basic: [{ key: 'username', value: '{{user}}' }, { key: 'password', value: 's3cret' }] },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('basic')
    expect(endpoints[0].authConfig).toEqual({ type: 'basic', username: '{{user}}', password: 's3cret' })
    expect(authChanges).toHaveLength(0)
  })

  it('maps a schema v2.0.0 object-shaped Basic block', () => {
    const col = makeCollection({
      item: [{ name: 'Basic', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'basic', basic: { username: 'ann' } } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toEqual({ type: 'basic', username: 'ann', password: '' })
  })

  it('maps API Key auth in a header and in the query string', () => {
    const col = makeCollection({
      item: [
        {
          name: 'Header Key',
          request: {
            method: 'GET',
            url: { raw: '/a' },
            auth: { type: 'apikey', apikey: [{ key: 'key', value: 'X-Token' }, { key: 'value', value: '{{apiKey}}' }, { key: 'in', value: 'header' }] },
          },
        },
        {
          name: 'Query Key',
          request: {
            method: 'GET',
            url: { raw: '/b' },
            auth: { type: 'apikey', apikey: [{ key: 'key', value: 'token' }, { key: 'value', value: '{{apiKey}}' }, { key: 'in', value: 'query' }] },
          },
        },
      ],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('api_key')
    expect(endpoints[0].authConfig).toEqual({ type: 'api_key', keyVariable: '{{apiKey}}', keyLocation: 'header', keyHeader: 'X-Token' })
    expect(endpoints[1].authConfig).toEqual({ type: 'api_key', keyVariable: '{{apiKey}}', keyLocation: 'query', keyParamName: 'token' })
    expect(authChanges).toHaveLength(0)
  })

  it('warns instead of mapping an API Key with a literal value — the app reads keys from variables', () => {
    const col = makeCollection({
      item: [{
        name: 'Literal Key',
        request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'apikey', apikey: [{ key: 'value', value: 'abc123' }] } },
      }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('inherit')
    expect(endpoints[0].authConfig).toBeNull()
    expect(authChanges).toEqual([['Literal Key', authChangeText('apikey')]])
  })

  it('imports Basic and API Key blocks with no value as inherit, without a warning (like an empty Bearer)', () => {
    const col = makeCollection({
      item: [
        { name: 'Basic', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'basic' } } },
        { name: 'Key', request: { method: 'GET', url: { raw: '/b' }, auth: { type: 'apikey' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints.map((e) => e.authType)).toEqual(['inherit', 'inherit'])
    expect(authChanges).toHaveLength(0)
  })

  it('reports no auth change for bearer auth, noauth, or absent auth', () => {
    const col = makeCollection({
      item: [
        { name: 'Bearer', request: { method: 'GET', url: { raw: '/a' }, auth: { type: 'bearer' } } },
        { name: 'Explicit None', request: { method: 'GET', url: { raw: '/b' }, auth: { type: 'noauth' } } },
        { name: 'Absent', request: { method: 'GET', url: { raw: '/c' } } },
      ],
    })
    const authChanges = unsupportedAuth(buildImportPlan(col, null))
    expect(authChanges).toHaveLength(0)
  })

  it('extracts the real bearer token value into authConfig (F-O3)', () => {
    const col = makeCollection({
      item: [{
        name: 'Secure',
        request: {
          method: 'GET',
          url: { raw: '/secure' },
          auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}' }] },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toEqual({ type: 'bearer', token: '{{accessToken}}' })
  })

  it('extracts the bearer token from a schema v2.0.0 object-shaped bearer block without throwing', () => {
    const col = makeCollection({
      item: [{
        name: 'Secure',
        request: {
          method: 'GET',
          url: { raw: '/secure' },
          auth: { type: 'bearer', bearer: { token: '{{accessToken}}' } },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toEqual({ type: 'bearer', token: '{{accessToken}}' })
    expect(endpoints[0].authType).toBe('bearer')
  })

  it('leaves authConfig null when a bearer auth block carries no token value', () => {
    const col = makeCollection({
      item: [{ name: 'Secure', request: { method: 'GET', url: { raw: '/secure' }, auth: { type: 'bearer' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toBeNull()
    expect(endpoints[0].authType).toBe('inherit')
  })

  it('inherits collection-root auth for a request that sets none of its own', () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
      item: [{ name: 'List', request: { method: 'GET', url: { raw: '/items' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authType).toBe('bearer')
    expect(endpoints[0].authConfig).toEqual({ type: 'bearer', token: '{{token}}' })
  })

  it('inherits folder-level auth over collection-root auth for its descendants', () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{rootToken}}' }] },
      item: [{
        name: 'Admin',
        auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{adminToken}}' }] },
        item: [{ name: 'List Users', request: { method: 'GET', url: { raw: '/admin/users' } } }],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toEqual({ type: 'bearer', token: '{{adminToken}}' })
  })

  it("a request's own auth overrides both folder- and collection-level inherited auth", () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{rootToken}}' }] },
      item: [{
        name: 'Admin',
        auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{adminToken}}' }] },
        item: [{
          name: 'One-off',
          request: {
            method: 'GET',
            url: { raw: '/admin/special' },
            auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{specialToken}}' }] },
          },
        }],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].authConfig).toEqual({ type: 'bearer', token: '{{specialToken}}' })
  })

  it("an explicit request-level noauth opts out of inherited collection auth, without a warning", () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
      item: [{ name: 'Public Health Check', request: { method: 'GET', url: { raw: '/health' }, auth: { type: 'noauth' } } }],
    })
    const plan = buildImportPlan(col, null)
    const { endpoints } = plan
    const authChanges = unsupportedAuth(plan)
    expect(endpoints[0].authType).toBe('none')
    expect(endpoints[0].authConfig).toBeNull()
    expect(authChanges).toHaveLength(0)
  })

  it('warns for each request inheriting an unsupported collection auth type', () => {
    const col = makeCollection({
      auth: { type: 'digest' },
      item: [
        { name: 'A', request: { method: 'GET', url: { raw: '/a' } } },
        { name: 'B', request: { method: 'GET', url: { raw: '/b' } } },
      ],
    })
    const authChanges = unsupportedAuth(buildImportPlan(col, null))
    expect(authChanges).toEqual([
      ['A', authChangeText('digest')],
      ['B', authChangeText('digest')],
    ])
  })

  it("maps url.query onto the endpoint's query params and drops the query string from its path", () => {
    const col = makeCollection({
      item: [{
        name: 'List',
        request: {
          method: 'GET',
          description: 'Paged list',
          url: {
            raw: '/items?page=2',
            query: [{ key: 'page', value: '2' }, { key: 'debug', value: '1', disabled: true }, { key: null, value: 'x' }],
          },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].path).toBe('/items')
    expect(endpoints[0].description).toBe('Paged list')
    expect(endpoints[0].queryParams).toEqual([
      { key: 'page', value: '2', enabled: true },
      { key: 'debug', value: '1', enabled: false },
    ])
  })

  it('keeps a query string in the path when the url has no query array', () => {
    const col = makeCollection({ item: [{ name: 'List', request: { method: 'GET', url: { raw: '/items?page=2' } } }] })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].path).toBe('/items?page=2')
    expect(endpoints[0].queryParams).toBeNull()
  })

  it('reads a description given as a { content } object', () => {
    const col = makeCollection({
      item: [{ name: 'A', request: { method: 'GET', url: { raw: '/a' }, description: { content: 'From v2.0' } } }],
    })
    expect(buildImportPlan(col, null).endpoints[0].description).toBe('From v2.0')
  })

  it("maps a request's own headers onto the endpoint (not only its examples) (F-O3)", () => {
    const col = makeCollection({
      item: [{
        name: 'List',
        request: {
          method: 'GET',
          url: { raw: '/items' },
          header: [
            { key: 'X-Tenant-Id', value: 'acme' },
            { key: 'Accept', value: 'application/vnd.myapi.v2+json' },
            { key: 'X-Disabled', value: 'skip', disabled: true },
          ],
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].headers).toEqual([
      { key: 'X-Tenant-Id', value: 'acme', enabled: true },
      { key: 'Accept', value: 'application/vnd.myapi.v2+json', enabled: true },
      { key: 'X-Disabled', value: 'skip', enabled: false },
    ])
  })

  it("maps a request's Postman path variables onto the endpoint's pathParams, keeping only keys in its path", () => {
    const col = makeCollection({
      item: [{
        name: 'Add Item',
        request: {
          method: 'POST',
          url: {
            raw: '{{baseUrl}}api/v1/pos/cart/:cart/items',
            variable: [{ key: 'cart', value: '123' }, { key: 'stale', value: 'x' }],
          },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].pathParams).toEqual({ cart: '123' })
  })

  it('seeds an empty value for a :name segment Postman carried no variable entry for', () => {
    const col = makeCollection({
      item: [{ name: 'Get Cart', request: { method: 'GET', url: { raw: '/cart/:cart' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].pathParams).toEqual({ cart: '' })
  })

  it('leaves endpoint pathParams null when the path has no :name segments', () => {
    const col = makeCollection({
      item: [{ name: 'List', request: { method: 'GET', url: { raw: '/items' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].pathParams).toBeNull()
  })

  it('leaves endpoint headers null when the request has none', () => {
    const col = makeCollection({
      item: [{ name: 'List', request: { method: 'GET', url: { raw: '/items' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].headers).toBeNull()
  })

  it('creates a folder and assigns depth=0', () => {
    const col = makeCollection({
      item: [{ name: 'Auth', item: [{ name: 'Login', request: { method: 'POST', url: { raw: '/login' } } }] }],
    })
    const { folders } = buildImportPlan(col, null)
    expect(folders).toHaveLength(1)
    expect(folders[0]).toMatchObject({ name: 'Auth', parentId: null, depth: 0 })
  })

  it('assigns correct depth and parentId for nested folders', () => {
    const col = makeCollection({
      item: [{
        name: 'Root', item: [{
          name: 'Child', item: [{ name: 'Ep', request: { method: 'GET', url: { raw: '/x' } } }],
        }],
      }],
    })
    const { folders } = buildImportPlan(col, null)
    expect(folders).toHaveLength(2)
    const root = folders.find((f) => f.name === 'Root')!
    const child = folders.find((f) => f.name === 'Child')!
    expect(root.depth).toBe(0)
    expect(root.parentId).toBeNull()
    expect(child.depth).toBe(1)
    expect(child.parentId).toBe(root._id)
  })

  it('creates every folder at its real Postman depth, with no flattening or name-prefixing', () => {
    const col = makeCollection({
      item: [{
        name: 'Root', item: [{
          name: 'Child', item: [{
            name: 'Grandchild', item: [{
              name: 'GreatGrandchild', item: [
                { name: 'Ep', request: { method: 'GET', url: { raw: '/x' } } },
              ],
            }],
          }],
        }],
      }],
    })
    const { folders, endpoints } = buildImportPlan(col, null)

    // All 4 levels become real folders — nothing is flattened.
    expect(folders).toHaveLength(4)
    expect(folders.map((f) => f.name).sort()).toEqual(['Child', 'Grandchild', 'GreatGrandchild', 'Root'])
    const root = folders.find((f) => f.name === 'Root')!
    const child = folders.find((f) => f.name === 'Child')!
    const grandchild = folders.find((f) => f.name === 'Grandchild')!
    const greatGrandchild = folders.find((f) => f.name === 'GreatGrandchild')!
    expect(child.parentId).toBe(root._id)
    expect(grandchild.parentId).toBe(child._id)
    expect(greatGrandchild.parentId).toBe(grandchild._id)
    expect(root.depth).toBe(0)
    expect(child.depth).toBe(1)
    expect(grandchild.depth).toBe(2)
    expect(greatGrandchild.depth).toBe(3)

    // The endpoint is attached to the real deepest folder, with no name-prefixing.
    expect(endpoints).toHaveLength(1)
    expect(endpoints[0].folderId).toBe(greatGrandchild._id)
    expect(endpoints[0].name).toBe('Ep')
  })

  it('creates independent sibling sub-subfolders at full depth', () => {
    const col = makeCollection({
      item: [{
        name: 'Root', item: [{
          name: 'Child', item: [
            { name: 'DeepA', item: [{ name: 'EpA', request: { method: 'GET', url: { raw: '/a' } } }] },
            { name: 'DeepB', item: [{ name: 'EpB', request: { method: 'GET', url: { raw: '/b' } } }] },
          ],
        }],
      }],
    })
    const { folders, endpoints } = buildImportPlan(col, null)

    expect(folders).toHaveLength(4)
    const deepA = folders.find((f) => f.name === 'DeepA')!
    const deepB = folders.find((f) => f.name === 'DeepB')!
    const epA = endpoints.find((e) => e.name === 'EpA')!
    const epB = endpoints.find((e) => e.name === 'EpB')!
    expect(epA.folderId).toBe(deepA._id)
    expect(epB.folderId).toBe(deepB._id)
    expect(deepA.parentId).toBe(deepB.parentId)
  })

  it('reports flattenedFolderCount=0 when nesting stays within the depth cap', () => {
    const col = makeCollection({
      item: [{ name: 'Root', item: [{ name: 'Child', item: [{ name: 'Ep', request: { method: 'GET', url: { raw: '/x' } } }] }] }],
    })
    const { flattenedFolderCount } = buildImportPlan(col, null)
    expect(flattenedFolderCount).toBe(0)
  })

  it('flattens folders nested at or beyond the backend depth cap (20) instead of 422ing mid-import', () => {
    // 25 nested folders — 5 beyond FolderService::MAX_DEPTH (20) — wrapping one leaf endpoint.
    let node: { name: string; item: unknown[] } | { name: string; request: unknown } = {
      name: 'Ep',
      request: { method: 'GET', url: { raw: '/x' } },
    }
    for (let i = 24; i >= 0; i--) {
      node = { name: `Level${i}`, item: [node] }
    }
    const col = makeCollection({ item: [node] })

    const { folders, endpoints, flattenedFolderCount } = buildImportPlan(col, null)

    // Only the first 20 levels (depth 0-19) become real folders; the rest are flattened.
    expect(folders).toHaveLength(20)
    expect(flattenedFolderCount).toBe(5)
    expect(Math.max(...folders.map((f) => f.depth))).toBe(19)
    expect(folders.some((f) => f.name === 'Level20')).toBe(false)
    expect(folders.some((f) => f.name === 'Level24')).toBe(false)

    // The endpoint (5 levels past the cap) is hoisted onto the deepest real folder, not dropped.
    const deepest = folders.find((f) => f.depth === 19)!
    expect(endpoints).toHaveLength(1)
    expect(endpoints[0].folderId).toBe(deepest._id)
  })

  it('assigns unique _ids across folders within a single plan', () => {
    const col = makeCollection({
      item: [
        { name: 'A', item: [{ name: 'Ep1', request: { method: 'GET', url: { raw: '/1' } } }] },
        { name: 'B', item: [{ name: 'Ep2', request: { method: 'GET', url: { raw: '/2' } } }] },
      ],
    })
    const { folders } = buildImportPlan(col, null)
    const ids = folders.map((f) => f._id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('produces independent id sequences across two plan builds', () => {
    const col = makeCollection({
      item: [{ name: 'Folder', item: [{ name: 'Ep', request: { method: 'GET', url: { raw: '/x' } } }] }],
    })
    const planA = buildImportPlan(col, null)
    const planB = buildImportPlan(col, null)
    expect(planA.folders[0]._id).toBe(planB.folders[0]._id)
  })

  it('skips empty folders (no items)', () => {
    const col = makeCollection({
      item: [{ name: 'Empty', item: [] }],
    })
    const { folders } = buildImportPlan(col, null)
    expect(folders).toHaveLength(0)
  })

  it('infers DTO fields from raw JSON body', () => {
    const body = { name: 'Alice', age: 30, active: true }
    const col = makeCollection({
      item: [{
        name: 'Create', request: {
          method: 'POST', url: { raw: '/users' },
          body: { mode: 'raw', raw: JSON.stringify(body) },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].dtoFields).toEqual([
      { name: 'name', type: 'string' },
      { name: 'age', type: 'integer' },
      { name: 'active', type: 'boolean' },
    ])
  })

  it('opens a raw JSON object body in Form mode and keeps any other raw body in Raw', () => {
    const modeOf = (raw: string) => buildImportPlan(makeCollection({
      item: [{ name: 'Ep', request: { method: 'POST', url: { raw: '/x' }, body: { mode: 'raw', raw } } }],
    }), null).endpoints[0].bodyMode
    expect(modeOf('{"name":"Ann","age":30,"tags":["a"]}')).toBe('form')
    expect(modeOf('[1,2,3]')).toBe('raw')
    expect(modeOf('not json')).toBe('raw')
    expect(modeOf('{"id": {{id}}}')).toBe('raw')
    expect(modeOf('{}')).toBe('raw')
  })

  it('stores a raw JSON object body the way Form writes it, so the endpoint opens saved', () => {
    const plan = buildImportPlan(makeCollection({
      item: [{ name: 'Ep', request: { method: 'POST', url: { raw: '/x' }, body: { mode: 'raw', raw: '{"a":1,"b":"x"}' } } }],
    }), null)
    expect(plan.endpoints[0].body).toBe('{\n  "a": 1,\n  "b": "x"\n}')
  })

  it('infers array type from JSON body', () => {
    const col = makeCollection({
      item: [{
        name: 'Ep', request: {
          method: 'POST', url: { raw: '/x' },
          body: { mode: 'raw', raw: JSON.stringify({ items: [] }) },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].dtoFields[0]).toMatchObject({ name: 'items', type: 'array' })
  })

  it('returns no DTO fields for non-object JSON body', () => {
    const col = makeCollection({
      item: [{
        name: 'Ep', request: {
          method: 'POST', url: { raw: '/x' },
          body: { mode: 'raw', raw: '[1,2,3]' },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].dtoFields).toHaveLength(0)
  })

  it('returns no DTO fields for invalid JSON body', () => {
    const col = makeCollection({
      item: [{
        name: 'Ep', request: {
          method: 'POST', url: { raw: '/x' },
          body: { mode: 'raw', raw: 'not json' },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].dtoFields).toHaveLength(0)
  })

  it('infers string DTO fields from formdata body', () => {
    const col = makeCollection({
      item: [{
        name: 'Upload', request: {
          method: 'POST', url: { raw: '/upload' },
          body: {
            mode: 'formdata',
            formdata: [
              { key: 'file', value: 'data' },
              { key: 'label', value: 'photo' },
              { key: 'skip', value: 'x', disabled: true },
            ],
          },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].dtoFields).toEqual([
      { name: 'file', type: 'string' },
      { name: 'label', type: 'string' },
      { name: 'skip', type: 'string' },
    ])
  })

  it('carries formdata values onto an urlencoded endpoint body, keeping a disabled row enabled so its value is not lost', () => {
    const col = makeCollection({
      item: [{
        name: 'Upload', request: {
          method: 'POST', url: { raw: '/upload' },
          body: {
            mode: 'formdata',
            formdata: [
              { key: 'user_code', value: '445' },
              { key: 'pharmacy_id', value: '01hs5xc3f5z66pzybyyjj39atx' },
              { key: 'pharmacy_id', value: '01hs8fwtr8gnkaev3b79824k52', disabled: true },
            ],
          },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    // Postboy has no multipart body: urlencoded is the closest wire format it sends.
    expect(endpoints[0].bodyMode).toBe('urlencoded')
    expect(endpoints[0].body).toBe('user_code=445&pharmacy_id=01hs5xc3f5z66pzybyyjj39atx&pharmacy_id=01hs8fwtr8gnkaev3b79824k52')
  })

  it('leaves form-data file fields out of the endpoint body, the example body and the DTO', () => {
    const formdata = [
      { key: 'cover', type: 'file', src: '/tmp/cover.png' },
      { key: 'caption', value: 'First edition', type: 'text' },
    ]
    const col = makeCollection({
      item: [{
        name: 'Upload cover',
        request: { method: 'POST', url: { raw: '/books/1/cover' }, body: { mode: 'formdata', formdata } },
        response: [{ name: 'Uploaded', code: 201, body: '{}' }],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].bodyMode).toBe('multipart')
    expect(JSON.parse(endpoints[0].body!)).toEqual([
      { key: 'cover', type: 'file', file_name: 'cover.png', enabled: true },
      { key: 'caption', type: 'text', value: 'First edition', enabled: true },
    ])
    expect(endpoints[0].examples[0].requestBody).toEqual({ caption: 'First edition' })
    expect(endpoints[0].dtoFields.map((f) => f.name)).toEqual(['caption'])
  })

  it('imports file fields as File rows: base names, one row per file, empty without a path, turned-off rows off', () => {
    const formdata = [
      { key: 'docs', type: 'file', src: ['/C:/tmp/a.pdf', 'C:\\tmp\\b.pdf'] },
      { key: 'avatar', type: 'file' },
      { key: 'note', value: 'x', disabled: true },
    ]
    const col = makeCollection({
      item: [{
        name: 'Upload',
        request: {
          method: 'POST', url: { raw: '/upload' },
          header: [{ key: 'Content-Type', value: 'multipart/form-data' }],
          body: { mode: 'formdata', formdata },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    expect(JSON.parse(plan.endpoints[0].body!)).toEqual([
      { key: 'docs', type: 'file', file_name: 'a.pdf', enabled: true },
      { key: 'docs', type: 'file', file_name: 'b.pdf', enabled: true },
      { key: 'avatar', type: 'file', file_name: '', enabled: true },
      { key: 'note', type: 'text', value: 'x', enabled: false },
    ])
    expect(plan.endpoints[0].headers).toEqual([{ key: 'Content-Type', value: 'multipart/form-data', enabled: false }])
    expect(plan.changes).toEqual([])
  })

  it('adds no marker Content-Type header to a form-data body with files', () => {
    const col = makeCollection({
      item: [{
        name: 'Upload', request: { method: 'POST', url: { raw: '/upload' }, body: { mode: 'formdata', formdata: [{ key: 'file', type: 'file', src: 'a.png' }] } },
      }],
    })
    expect(buildImportPlan(col, null).endpoints[0]).toMatchObject({ bodyMode: 'multipart', headers: null, dtoFields: [] })
  })

  it('carries urlencoded values onto the endpoint body', () => {
    const col = makeCollection({
      item: [{
        name: 'Form', request: {
          method: 'POST', url: { raw: '/form' },
          body: { mode: 'urlencoded', urlencoded: [{ key: 'email', value: 'a@b.com' }] },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].bodyMode).toBe('urlencoded')
    expect(endpoints[0].body).toBe('email=a%40b.com')
  })

  it('infers string DTO fields from urlencoded body', () => {
    const col = makeCollection({
      item: [{
        name: 'Form', request: {
          method: 'POST', url: { raw: '/form' },
          body: {
            mode: 'urlencoded',
            urlencoded: [{ key: 'email', value: 'a@b.com' }],
          },
        },
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].dtoFields).toEqual([{ name: 'email', type: 'string' }])
  })

  it('extracts examples from saved responses', () => {
    const col = makeCollection({
      item: [{
        name: 'Get', request: { method: 'GET', url: { raw: '/items' } },
        response: [
          { name: 'Success', code: 200, body: JSON.stringify({ id: 1 }) },
          { name: 'Not Found', code: 404, body: null },
        ],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].examples).toHaveLength(2)
    expect(endpoints[0].examples[0]).toMatchObject({ name: 'Success', statusCode: 200, responseBody: { id: 1 } })
    expect(endpoints[0].examples[1]).toMatchObject({ name: 'Not Found', statusCode: 404, responseBody: null })
  })

  it('keeps formdata and urlencoded example request body values, excluding disabled rows', () => {
    const col = makeCollection({
      item: [{
        name: 'Login',
        request: { method: 'POST', url: { raw: '/login' } },
        response: [
          {
            name: 'Form OK', code: 200, body: null,
            originalRequest: {
              method: 'POST', url: { raw: '/login' },
              body: {
                mode: 'formdata',
                formdata: [
                  { key: 'email', value: 'a@b.com' },
                  { key: 'password', value: 'secret' },
                  { key: 'otp', value: '123', disabled: true },
                ],
              },
            },
          },
          {
            name: 'Urlencoded OK', code: 200, body: null,
            originalRequest: {
              method: 'POST', url: { raw: '/login' },
              body: { mode: 'urlencoded', urlencoded: [{ key: 'email', value: 'c@d.com' }, { key: 'note' }] },
            },
          },
        ],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].examples[0].requestBody).toEqual({ email: 'a@b.com', password: 'secret' })
    expect(endpoints[0].examples[1].requestBody).toEqual({ email: 'c@d.com', note: '' })
  })

  it('imports an example whose form rows are all disabled with no request body', () => {
    const col = makeCollection({
      item: [{
        name: 'Login',
        request: { method: 'POST', url: { raw: '/login' } },
        response: [{
          name: 'Nothing sent', code: 200, body: null,
          originalRequest: {
            method: 'POST', url: { raw: '/login' },
            body: { mode: 'formdata', formdata: [{ key: 'email', value: 'a@b.com', disabled: true }] },
          },
        }],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].examples[0].requestBody).toBeNull()
  })

  it('keeps a response body that is not a JSON object as text, and the response headers (UX-examples-text-headers)', () => {
    const col = makeCollection({
      item: [{
        name: 'Ep', request: { method: 'GET', url: { raw: '/x' } },
        response: [
          { name: 'HTML', code: 200, body: '<html/>', header: [{ key: 'Content-Type', value: 'text/html' }] },
          { name: 'List', code: 200, body: '[{"id":1}]' },
          { name: 'JSON', code: 200, body: '{"id":1}', header: 'legacy string header' },
          { name: 'Empty', code: 204, body: '' },
        ],
      }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].examples.map(({ responseBody, responseBodyText, responseHeaders }) => ({ responseBody, responseBodyText, responseHeaders }))).toEqual([
      { responseBody: null, responseBodyText: '<html/>', responseHeaders: { 'Content-Type': 'text/html' } },
      { responseBody: null, responseBodyText: '[{"id":1}]', responseHeaders: null },
      { responseBody: { id: 1 }, responseBodyText: null, responseHeaders: null },
      { responseBody: null, responseBodyText: null, responseHeaders: null },
    ])
  })

  it('extracts collection variables, excluding disabled ones', () => {
    const col = makeCollection({
      variable: [
        { key: 'tenant', value: 'acme' },
        { key: 'version', value: 'v1', disabled: true },
      ],
    })
    const { collectionVariables } = buildImportPlan(col, null)
    expect(collectionVariables).toEqual([{ key: 'tenant', value: 'acme' }])
  })

  it('takes a baseUrl collection variable as the Base URL, not as a project variable (it is reserved)', () => {
    const col = makeCollection({
      variable: [
        { key: 'baseUrl', value: 'http://localhost' },
        { key: 'tenant', value: 'acme' },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('http://localhost')
    expect(plan.collectionVariables).toEqual([{ key: 'tenant', value: 'acme' }])
  })

  it('merges environment file into plan', () => {
    const env = makeEnvFile('Production', [
      { key: 'host', value: 'https://api.example.com', enabled: true },
      { key: 'disabled', value: 'x', enabled: false },
    ])
    const { environments } = buildImportPlan(makeCollection(), [env])
    expect(environments).toEqual([{ name: 'Production', variables: [{ key: 'host', value: 'https://api.example.com' }] }])
  })

  it('has no environments when no environment file is given', () => {
    const { environments, globalVariables } = buildImportPlan(makeCollection(), null)
    expect(environments).toEqual([])
    expect(globalVariables).toEqual([])
  })

  it('keeps every environment file, in the order chosen', () => {
    const plan = buildImportPlan(makeCollection(), [
      makeEnvFile('Staging', [{ key: 'host', value: 'https://staging.example.com' }]),
      makeEnvFile('Production', [{ key: 'host', value: 'https://api.example.com' }]),
    ])
    expect(plan.environments.map((env) => env.name)).toEqual(['Staging', 'Production'])
    expect(plan.environments[1].variables).toEqual([{ key: 'host', value: 'https://api.example.com' }])
  })

  it('reads a globals file into globalVariables, not an environment', () => {
    const globals = { name: 'My Workspace Globals', _postman_variable_scope: 'globals', values: [
      { key: 'token', value: 'abc', enabled: true },
      { key: 'off', value: 'x', enabled: false },
    ] }
    const plan = buildImportPlan(makeCollection(), [globals])
    expect(plan.environments).toEqual([])
    expect(plan.globalVariables).toEqual([{ key: 'token', value: 'abc' }])
  })

  it('marks a Postman secret value as secret', () => {
    const plan = buildImportPlan(makeCollection(), [makeEnvFile('Staging', [
      { key: 'password', value: 'p', type: 'secret' },
      { key: 'host', value: 'h', type: 'default' },
    ])])
    expect(plan.environments[0].variables).toEqual([
      { key: 'password', value: 'p', secret: true },
      { key: 'host', value: 'h' },
    ])
  })

  describe("each environment's host (UX-postman-env-base-url)", () => {
    const usersAt = (raw: string) => [{ name: 'Users', request: { method: 'GET', url: { raw } } }]

    it("moves an environment file's reserved baseUrl to apiHost, unless the file sets apiHost too", () => {
      const plan = buildImportPlan(null, [
        makeEnvFile('Staging', [{ key: 'baseUrl', value: 'https://staging.example.com' }]),
        makeEnvFile('Production', [{ key: 'baseUrl', value: 'https://x' }, { key: 'apiHost', value: 'https://api.example.com' }]),
      ])
      expect(plan.environments[0].variables).toEqual([{ key: 'apiHost', value: 'https://staging.example.com' }])
      expect(plan.environments[1].variables).toEqual([{ key: 'apiHost', value: 'https://api.example.com' }])
      // Without a collection, the Base URL follows apiHost too.
      expect(plan.baseUrl).toBe('{{apiHost}}')
      expect(plan.hostVariable).toBe('apiHost')
    })

    it("moves baseUrl over an empty apiHost row in the same file", () => {
      const plan = buildImportPlan(null, [makeEnvFile('Production', [
        { key: 'baseUrl', value: 'https://api.example.com' },
        { key: 'apiHost', value: '' },
      ])])
      expect(plan.environments[0].variables).toEqual([{ key: 'apiHost', value: 'https://api.example.com' }])
    })

    it('makes a reserved baseUrl the {{apiHost}} Base URL when environment files set it, the collection value filling the rest', () => {
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'baseUrl', value: 'https://staging.example.com' }], item: usersAt('{{baseUrl}}/users') }),
        [makeEnvFile('Production', [{ key: 'baseUrl', value: 'https://api.example.com' }])],
      )
      expect(plan.baseUrl).toBe('{{apiHost}}')
      expect(plan.hostVariable).toBe('apiHost')
      expect(plan.endpoints[0].path).toBe('/users')
      expect(plan.collectionVariables).toEqual([{ key: 'apiHost', value: 'https://staging.example.com' }])
    })

    it("keeps the collection's own Base URL when no environment file sets the host", () => {
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'baseUrl', value: 'https://staging.example.com' }], item: usersAt('{{baseUrl}}/users') }),
        [makeEnvFile('Production', [{ key: 'token', value: 't' }])],
      )
      expect(plan.baseUrl).toBe('https://staging.example.com')
      expect(plan.hostVariable).toBeNull()
      expect(plan.collectionVariables).toEqual([])
    })

    it('keeps a non-reserved host variable under its own name', () => {
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'base_url', value: 'https://staging.example.com' }], item: usersAt('{{base_url}}/users') }),
        [makeEnvFile('Production', [{ key: 'base_url', value: 'https://api.example.com' }])],
      )
      expect(plan.baseUrl).toBe('{{base_url}}')
      expect(plan.hostVariable).toBe('base_url')
      expect(plan.collectionVariables).toEqual([{ key: 'base_url', value: 'https://staging.example.com' }])
    })

    it('keeps the stripped /api in a Base URL that follows {{host}}', () => {
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'host', value: '' }], item: usersAt('{{host}}/api/users') }),
        [makeEnvFile('Production', [{ key: 'host', value: 'https://api.example.com' }])],
      )
      expect(plan.endpoints[0].path).toBe('/users')
      expect(plan.baseUrl).toBe('{{host}}/api')
      expect(plan.hostVariable).toBe('host')
    })

    it('makes {{baseUrl}} paths with no collection value relative to an {{apiHost}} Base URL', () => {
      const plan = buildImportPlan(
        makeCollection({ item: usersAt('{{baseUrl}}/users') }),
        [makeEnvFile('Production', [{ key: 'baseUrl', value: 'https://api.example.com' }])],
      )
      expect(plan.endpoints[0].path).toBe('/users')
      expect(plan.baseUrl).toBe('{{apiHost}}')
    })

    it("doesn't take an apiHost a file sets of its own for the collection's baseUrl", () => {
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'baseUrl', value: 'https://{{apiHost}}/v1' }], item: usersAt('{{baseUrl}}/users') }),
        [makeEnvFile('Production', [{ key: 'apiHost', value: 'api.example.com' }])],
      )
      expect(plan.baseUrl).toBe('https://{{apiHost}}/v1')
      expect(plan.hostVariable).toBeNull()
      expect(plan.collectionVariables).toEqual([])
    })

    it('keeps a templated collection baseUrl, whose {{variable}} already follows the environment', () => {
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'baseUrl', value: 'https://{{host}}/api' }], item: usersAt('{{baseUrl}}/users') }),
        [makeEnvFile('Production', [{ key: 'baseUrl', value: 'https://api.example.com' }])],
      )
      expect(plan.baseUrl).toBe('https://{{host}}/api')
      expect(plan.hostVariable).toBeNull()
      // An `apiHost` holding `{{host}}` would never resolve — nothing is seeded.
      expect(plan.collectionVariables).toEqual([])
    })

    it('leaves {{baseUrl}} paths alone without an environment file that sets the host', () => {
      const plan = buildImportPlan(makeCollection({ item: usersAt('{{baseUrl}}/users') }), null)
      expect(plan.endpoints[0].path).toBe('{{baseUrl}}/users')
      expect(plan.baseUrl).toBeNull()
      expect(plan.hostVariable).toBeNull()
    })
  })

  it('plans environment files without a collection', () => {
    const plan = buildImportPlan(null, [makeEnvFile(' Staging ', [{ key: 'host', value: 'x' }])])
    expect(plan.collectionName).toBeNull()
    expect(plan.endpoints).toEqual([])
    expect(plan.folders).toEqual([])
    expect(plan.environments).toEqual([{ name: 'Staging', variables: [{ key: 'host', value: 'x' }] }])
  })

  it('uses url.raw as path', () => {
    const col = makeCollection({
      item: [{ name: 'Ep', request: { method: 'GET', url: { raw: '{{baseUrl}}/items/{{id}}' } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].path).toBe('{{baseUrl}}/items/{{id}}')
  })

  it('falls back to joining url.path when raw is absent', () => {
    const col = makeCollection({
      item: [{ name: 'Ep', request: { method: 'GET', url: { path: ['users', ':id'] } } }],
    })
    const { endpoints } = buildImportPlan(col, null)
    expect(endpoints[0].path).toBe('/users/:id')
  })

  // ── Track D: Base URL detection & stripping ───────────────────────────────────

  it('detects baseUrl from collection variable and strips from paths', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
        { name: 'Get Posts', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/posts' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://api.example.com/v1')
    expect(plan.baseUrlVariableKey).toBe('baseUrl')
    expect(plan.endpoints[0].path).toBe('/users')
    expect(plan.endpoints[1].path).toBe('/posts')
  })

  it('detects baseUrl from base_url variable (snake_case)', () => {
    const col = makeCollection({
      variable: [{ key: 'base_url', value: 'https://api.example.com/api' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/api/users' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://api.example.com/api')
    // Only the exact 'baseUrl' key feeds resolveBaseUrl (interpolation.ts) — 'base_url' is
    // a near-miss that stays inert, so it doesn't need the project.base_url template treatment.
    expect(plan.baseUrlVariableKey).toBe('base_url')
    expect(plan.endpoints[0].path).toBe('/users')
  })

  it('detects common base URL from endpoint paths when no variable present', () => {
    const col = makeCollection({
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://rx-dev.isupply.tech/isupply-development/api/v1/users' } } },
        { name: 'Get Posts', request: { method: 'GET', url: { raw: 'https://rx-dev.isupply.tech/isupply-development/api/v1/posts' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://rx-dev.isupply.tech/isupply-development/api/')
    expect(plan.baseUrlVariableKey).toBeNull()
    expect(plan.endpoints[0].path).toBe('/v1/users')
    expect(plan.endpoints[1].path).toBe('/v1/posts')
  })

  it('strips base URL path from endpoint paths (overlap guard)', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [
        // Path already has the base prefix - should be stripped
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
        // Path without base prefix - should remain as-is
        { name: 'Get Health', request: { method: 'GET', url: { raw: '/health' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://api.example.com/v1')
    expect(plan.endpoints[0].path).toBe('/users')
    expect(plan.endpoints[1].path).toBe('/health')
  })

  it('handles re-import: plan paths already stripped, guard prevents double-stripping', () => {
    // Simulate a plan that already has baseUrl and stripped paths
    buildImportPlan({
      info: { name: 'Test', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
      ],
    }, null)

    // Re-import: build plan again (simulating importing into existing project)
    const plan2 = buildImportPlan({
      info: { name: 'Test', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
      ],
    }, null)

    expect(plan2.baseUrl).toBe('https://api.example.com/v1')
    expect(plan2.endpoints[0].path).toBe('/users')
    // Paths should not be double-stripped (e.g., not become 'users' without leading slash)
    expect(plan2.endpoints[0].path).not.toBe('users')
    expect(plan2.endpoints[0].path.startsWith('/')).toBe(true)
  })

  it('does not strip when baseUrl is not a prefix of path', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: '/users' } } }, // Relative path, not absolute URL
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://api.example.com/v1')
    expect(plan.endpoints[0].path).toBe('/users')
  })

  it('returns null baseUrl when no common prefix found', () => {
    const col = makeCollection({
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
        { name: 'Get Posts', request: { method: 'GET', url: { raw: 'https://other.example.com/v1/posts' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBeNull()
    expect(plan.endpoints[0].path).toBe('https://api.example.com/v1/users')
    expect(plan.endpoints[1].path).toBe('https://other.example.com/v1/posts')
  })

  it('does not treat a single absolute-URL endpoint as its own base URL', () => {
    // Regression: a lone absolute-URL path has no "common" prefix to compare
    // against, so it must not be mistaken for a base URL (which would strip
    // the endpoint's own path down to nothing).
    const col = makeCollection({
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBeNull()
    expect(plan.endpoints[0].path).toBe('https://api.example.com/v1/users')
  })

  // ── Track E: /api/ segment normalization ──────────────────────────────────────

  it('strips a leading {{var}}/api prefix from a path when the base-url variable has no resolvable value', () => {
    const col = makeCollection({
      variable: [{ key: 'base_url', value: '' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: '{{base_url}}/api/users' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    // The empty variable value means detectBaseUrlFromVariables finds nothing to strip —
    // the /api/ segment normalization must still fire independently.
    expect(plan.baseUrl).toBeNull()
    expect(plan.endpoints[0].path).toBe('/users')
  })

  it('strips /api/ from a path with no base-url variable at all', () => {
    const col = makeCollection({
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: '{{host}}/api/v1/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('/v1/users')
  })

  it('leaves a path with no /api/ segment untouched', () => {
    const col = makeCollection({
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: '{{base_url}}/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('{{base_url}}/users')
  })

  it('does not misfire on a path segment that merely starts with "api" (e.g. /apiKey/)', () => {
    const col = makeCollection({
      item: [{ name: 'Get Key', request: { method: 'GET', url: { raw: '{{base_url}}/apiKey/rotate' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('{{base_url}}/apiKey/rotate')
  })

  it('strips api/ when it directly abuts the closing }} of the base-url variable with no slash', () => {
    // Postman exports this shape verbatim when a user types "{{baseUrl}}api/..." into the
    // URL bar without a separating slash (seen in a real "Rx" collection import) — the
    // segment isn't introduced by a "/" here, only by the variable's own "}}".
    const col = makeCollection({
      item: [{ name: 'Login', request: { method: 'POST', url: { raw: '{{baseUrl}}api/v1/auth/login' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('/v1/auth/login')
  })

  it('strips a bare leading api/ segment with nothing before it', () => {
    const col = makeCollection({
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: 'api/v1/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('/v1/users')
  })

  it('strips a bare trailing /api segment down to "/"', () => {
    const col = makeCollection({
      item: [{ name: 'Ping', request: { method: 'GET', url: { raw: '{{base_url}}/api' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('/')
  })

  it('keeps an absolute URL on another host whole, /api segment and all', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://staging.bookstore.example.test/api' }],
      item: [
        { name: 'Books', request: { method: 'GET', url: { raw: '{{baseUrl}}/books' } } },
        { name: 'Legacy summary', request: { method: 'GET', url: { raw: 'https://legacy.bookstore.example.test/v1/reports/api/summary' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.path)).toEqual(['/books', 'https://legacy.bookstore.example.test/v1/reports/api/summary'])
  })

  it('keeps an absolute URL whole when no base URL was detected', () => {
    const col = makeCollection({
      item: [{ name: 'Legacy', request: { method: 'GET', url: { raw: 'https://legacy.example.test/api/summary' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('https://legacy.example.test/api/summary')
  })

  it('never strips an api segment that is not the first one', () => {
    const col = makeCollection({
      item: [
        { name: 'Docs', request: { method: 'GET', url: { raw: '{{base_url}}/docs/api' } } },
        { name: 'Report', request: { method: 'GET', url: { raw: '/v1/reports/api/summary' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.path)).toEqual(['{{base_url}}/docs/api', '/v1/reports/api/summary'])
  })

  it('keeps /api on the path when the detected base URL is a bare host', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com' }],
      item: [{ name: 'Users', request: { method: 'GET', url: { raw: 'https://api.example.com/api/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://api.example.com')
    expect(plan.endpoints[0].path).toBe('/api/users')
  })

  it('strips nothing when the /api prefixes sit behind different host variables', () => {
    const col = makeCollection({
      item: [
        { name: 'Users', request: { method: 'GET', url: { raw: '{{base_url}}/api/users' } } },
        { name: 'Login', request: { method: 'POST', url: { raw: '{{auth_url}}/api/login' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.path)).toEqual(['{{base_url}}/api/users', '{{auth_url}}/api/login'])
  })

  it('strips a shared host variable prefix alongside a bare /api path', () => {
    const col = makeCollection({
      item: [
        { name: 'Users', request: { method: 'GET', url: { raw: '{{base_url}}/api/users' } } },
        { name: 'Orders', request: { method: 'GET', url: { raw: '{{ base_url }}/api/orders' } } },
        { name: 'Ping', request: { method: 'GET', url: { raw: '/api/ping' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.path)).toEqual(['/users', '/orders', '/ping'])
  })

  it('is a no-op when the old baseUrl-detection heuristic already stripped the path fully', () => {
    const col = makeCollection({
      variable: [{ key: 'base_url', value: 'https://api.example.com/api' }],
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/api/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('/users')
  })

  it('strips a leading {{baseUrl}} token when that variable carries the base URL, keeping an /api segment', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com' }],
      item: [
        { name: 'A', request: { method: 'GET', url: { raw: '{{baseUrl}}/api/users' } } },
        { name: 'B', request: { method: 'GET', url: { raw: '{{ baseUrl }}orders' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.path)).toEqual(['/api/users', '/orders'])
  })

  it('leaves an absolute-URL path on another host alone when the base URL has no path', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com' }],
      item: [
        { name: 'Other', request: { method: 'GET', url: { raw: 'https://status.example.org/ping' } } },
        { name: 'Same', request: { method: 'GET', url: { raw: 'https://api.example.com/users' } } },
        { name: 'Prefix only', request: { method: 'GET', url: { raw: 'https://api.example.com.evil/x' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.path)).toEqual(['https://status.example.org/ping', '/users', 'https://api.example.com.evil/x'])
  })

  it('includes baseUrl in planCounts', () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [
        { name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.baseUrl).toBe('https://api.example.com/v1')
    // planCounts doesn't include baseUrl in count, just verify plan structure
    expect(plan.endpoints).toHaveLength(1)
  })
})

// ── "What changes" report (UX-import-silent-changes) ─────────────────────────

describe('buildImportPlan — what changes', () => {
  const script = (listen: string, exec: string[] | string = ['pm.test("ok", () => {})']) => ({ listen, script: { exec } })

  it('names each request, folder and the collection whose scripts are dropped', () => {
    const col = makeCollection({
      info: { name: 'My API', schema: V21_SCHEMA, description: 'All about books' },
      event: [script('prerequest')],
      item: [{
        name: 'Auth',
        description: 'Login and tokens',
        event: [script('test')],
        item: [
          { name: 'Login', event: [script('test'), script('prerequest', '   ')], request: { method: 'POST', url: { raw: '/login' } } },
          { name: 'Logout', event: [{ ...script('test'), disabled: true }], request: { method: 'POST', url: { raw: '/logout' } } },
        ],
      }],
    })
    const plan = buildImportPlan(col, null)
    const folderId = plan.folders[0]._id
    const loginId = plan.endpoints[0]._id
    expect(plan.changes).toEqual([
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.preRequestScript, subject: 'My API', endpointId: null, folderId: null },
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.testScript, subject: 'Auth', endpointId: null, folderId },
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.folderDescription, subject: 'Auth', endpointId: null, folderId },
      // A blank pre-request script and a disabled test script are nothing to lose.
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.testScript, subject: 'Login', endpointId: loginId, folderId },
    ])
  })

  it('imports a test script that saves a response value as Extractions rules (UX-import-token-script)', () => {
    const col = makeCollection({
      event: [script('test', "pm.environment.set('accessToken', pm.response.json().token);")],
      item: [
        { name: 'Login', event: [script('test', "pm.environment.set('accessToken', pm.response.json().token);")], request: { method: 'POST', url: { raw: '/login' } } },
        {
          name: 'Refresh',
          event: [script('test', ['var jsonData = pm.response.json();', "pm.globals.set('refresh', jsonData.refresh_token);", 'pm.test("ok", () => {});'])],
          request: { method: 'POST', url: { raw: '/refresh' } },
        },
        { name: 'Ping', event: [{ ...script('test', "pm.environment.set('x', pm.response.json().x);"), disabled: true }], request: { method: 'GET', url: { raw: '/ping' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    const [login, refresh, ping] = plan.endpoints
    expect(login.chainRules).toEqual([{ json_path: 'token', variable_key: 'accessToken', scope: 'env' }])
    expect(refresh.chainRules).toEqual([{ json_path: 'refresh_token', variable_key: 'refresh', scope: 'global' }])
    expect(ping.chainRules).toBeUndefined()
    expect(plan.changes).toEqual([
      // The collection's own scripts run around every request in Postman; they stay dropped.
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.testScript, subject: 'My API', endpointId: null, folderId: null },
      { group: 'changed', what: IMPORT_CHANGE_TEXT.testScriptRules, subject: 'Login (accessToken)', endpointId: login._id, folderId: null },
      { group: 'changed', what: IMPORT_CHANGE_TEXT.testScriptRules, subject: 'Refresh (refresh)', endpointId: refresh._id, folderId: null },
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.testScriptRest, subject: 'Refresh', endpointId: refresh._id, folderId: null },
    ])
  })

  it('reports HEAD and OPTIONS imported as GET', () => {
    const col = makeCollection({
      item: [
        { name: 'Health', request: { method: 'HEAD', url: { raw: '/health' } } },
        { name: 'CORS preflight', request: { method: 'options', url: { raw: '/books' } } },
        { name: 'List', request: { method: 'GET', url: { raw: '/books' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints.map((e) => e.method)).toEqual(['GET', 'GET', 'GET'])
    expect(plan.changes).toEqual([
      expect.objectContaining({ group: 'changed', what: methodChangeText('HEAD'), subject: 'Health' }),
      expect.objectContaining({ group: 'changed', what: methodChangeText('OPTIONS'), subject: 'CORS preflight' }),
    ])
  })

  it('reports a text-only form-data body sent urlencoded and its disabled fields sent enabled', () => {
    const col = makeCollection({
      item: [{
        name: 'Upload cover',
        request: {
          method: 'POST', url: { raw: '/cover' },
          body: { mode: 'formdata', formdata: [
            { key: 'caption', value: 'x' },
            { key: 'alt', value: 'y', disabled: true },
          ] },
        },
      }, {
        name: 'Login form',
        request: { method: 'POST', url: { raw: '/login' }, body: { mode: 'urlencoded', urlencoded: [{ key: 'user', value: 'a' }] } },
      }],
    })
    const changes = buildImportPlan(col, null).changes.map(({ group, what, subject }) => ({ group, what, subject }))
    expect(changes).toEqual([
      { group: 'changed', what: IMPORT_CHANGE_TEXT.formDataBody, subject: 'Upload cover' },
      { group: 'changed', what: IMPORT_CHANGE_TEXT.disabledBodyFields, subject: 'Upload cover (alt)' },
    ])
  })

  it('reports GraphQL bodies, field descriptions and repeated example response headers', () => {
    const col = makeCollection({
      item: [
        { name: 'Search', request: { method: 'POST', url: { raw: '/graphql' }, body: { mode: 'graphql', graphql: { query: '{ books { id } }' } } } },
        {
          name: 'List books',
          request: { method: 'GET', url: { raw: '/books?page=1', query: [{ key: 'page', value: '1', description: 'Page number' }] } },
          response: [
            { name: 'OK', code: 200, body: '[{"id":1}]', header: [{ key: 'Content-Type', value: 'application/json' }] },
            { name: 'Login', code: 200, body: 'ok', header: [{ key: 'Set-Cookie', value: 'a=1' }, { key: 'Set-Cookie', value: 'b=2' }] },
          ],
        },
        { name: 'Plain', request: { method: 'GET', url: { raw: '/plain' } }, response: [{ name: 'OK', code: 200, body: '{"ok":true}' }, { name: 'Empty', code: 204, body: '' }] },
      ],
    })
    const changes = buildImportPlan(col, null).changes.map(({ what, subject }) => [what, subject])
    expect(changes).toEqual([
      [IMPORT_CHANGE_TEXT.graphqlBody, 'Search'],
      [IMPORT_CHANGE_TEXT.descriptions, 'List books'],
      [IMPORT_CHANGE_TEXT.exampleRepeatedHeaders, 'List books (Set-Cookie)'],
      // Its example's Set-Cookie response header is a credential, so the import masks it.
      [IMPORT_CHANGE_TEXT.maskedExamples, 'List books'],
    ])
  })

  it('reports unsupported auth as changed and folder auth copied onto its requests as a caveat', () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
      item: [
        { name: 'Root', request: { method: 'GET', url: { raw: '/me' } } },
        {
          name: 'Admin',
          auth: { type: 'basic', basic: [{ key: 'username', value: 'admin' }] },
          item: [
            { name: 'Stats', request: { method: 'GET', url: { raw: '/stats' } } },
            { name: 'Own', request: { method: 'GET', url: { raw: '/own' }, auth: { type: 'noauth' } } },
            { name: 'Legacy', request: { method: 'GET', url: { raw: '/legacy' }, auth: { type: 'digest' } } },
          ],
        },
      ],
    })
    const changes = buildImportPlan(col, null).changes.map(({ group, what, subject }) => ({ group, what, subject }))
    expect(changes).toEqual([
      { group: 'caveat', what: IMPORT_CHANGE_TEXT.folderAuth, subject: 'Stats' },
      { group: 'changed', what: authChangeText('digest'), subject: 'Legacy' },
    ])
  })

  it('reports a leading /api moved into the Base URL', () => {
    const col = makeCollection({
      variable: [{ key: 'base_url', value: '' }],
      item: [
        { name: 'Users', request: { method: 'GET', url: { raw: '{{base_url}}/api/users' } } },
        { name: 'Docs', request: { method: 'GET', url: { raw: '/docs/api' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].path).toBe('/users')
    expect(plan.changes).toEqual([
      expect.objectContaining({ group: 'caveat', what: apiPrefixChangeText('base_url'), subject: 'Users' }),
    ])
    expect(apiPrefixChangeText('base_url')).toContain('{{base_url}}/api')
  })

  it('turns off a form-data request\u2019s multipart Content-Type header, and says so', () => {
    const col = makeCollection({
      item: [{
        name: 'Upload',
        request: {
          method: 'POST', url: { raw: '/upload' },
          header: [{ key: 'content-type', value: 'multipart/form-data; boundary=x' }, { key: 'X-Id', value: '1' }],
          body: { mode: 'formdata', formdata: [{ key: 'caption', value: 'x' }] },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.endpoints[0].headers).toEqual([
      { key: 'content-type', value: 'multipart/form-data; boundary=x', enabled: false },
      { key: 'X-Id', value: '1', enabled: true },
    ])
    expect(plan.changes.map((c) => c.what)).toEqual([IMPORT_CHANGE_TEXT.formDataBody, IMPORT_CHANGE_TEXT.multipartHeader])
  })

  it('reports descriptions on headers, path variables and form fields', () => {
    const col = makeCollection({
      item: [
        { name: 'Header', request: { method: 'GET', url: { raw: '/a' }, header: [{ key: 'X-Id', value: '1', description: 'Tenant' }] } },
        { name: 'Path', request: { method: 'GET', url: { raw: '/b/:id', variable: [{ key: 'id', value: '1', description: { content: 'Book id' } }] } } },
        { name: 'Form', request: { method: 'POST', url: { raw: '/c' }, body: { mode: 'urlencoded', urlencoded: [{ key: 'q', value: '1', description: 'Query' }] } } },
        { name: 'Blank', request: { method: 'GET', url: { raw: '/d' }, header: [{ key: 'X-Id', value: '1', description: '  ' }] } },
      ],
    })
    const changes = buildImportPlan(col, null).changes
    expect(changes.map((c) => [c.what, c.subject])).toEqual([
      [IMPORT_CHANGE_TEXT.descriptions, 'Header'],
      [IMPORT_CHANGE_TEXT.descriptions, 'Path'],
      [IMPORT_CHANGE_TEXT.descriptions, 'Form'],
    ])
  })

  it('adds the collection-auth caveat only for an existing project, on the requests that inherited it', () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
      item: [
        { name: 'Me', request: { method: 'GET', url: { raw: '/me' } } },
        { name: 'Open', request: { method: 'GET', url: { raw: '/open' }, auth: { type: 'noauth' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(collectionAuthChanges(plan, 'new')).toEqual([])
    expect(collectionAuthChanges(plan, 'existing')).toEqual([
      { group: 'caveat', what: IMPORT_CHANGE_TEXT.collectionAuth, subject: 'Me', endpointId: plan.endpoints[0]._id, folderId: null },
    ])
  })

  it("keeps the collection description for a new project's Description, and reports it dropped only for an existing project", () => {
    const plan = buildImportPlan(makeCollection({ info: { name: 'My API', schema: V21_SCHEMA, description: { content: 'All about books' } } }), null)
    expect(plan.collectionDescription).toBe('All about books')
    expect(plan.changes).toEqual([])
    expect(collectionDescriptionChanges(plan, 'new')).toEqual([])
    expect(collectionDescriptionChanges(plan, 'existing')).toEqual([
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.collectionDescription, subject: 'My API', endpointId: null, folderId: null },
    ])
    expect(buildImportPlan(makeCollection({ info: { name: 'Bare', schema: V21_SCHEMA, description: '  ' } }), null).collectionDescription).toBeNull()
  })

  it('has no changes for a collection that imports as it is', () => {
    const col = makeCollection({
      item: [{ name: 'Create', request: { method: 'POST', url: { raw: '/books' }, header: [{ key: 'X-Id', value: '1', disabled: true }], body: { mode: 'raw', raw: '{"a":1}' } } }],
    })
    expect(buildImportPlan(col, null).changes).toEqual([])
  })

  it('keeps only the selected requests’ changes, and a folder’s while one of its requests is selected', () => {
    const col = makeCollection({
      item: [
        { name: 'Health', request: { method: 'HEAD', url: { raw: '/health' } } },
        { name: 'Auth', event: [script('test')], item: [{ name: 'Login', request: { method: 'OPTIONS', url: { raw: '/login' } } }] },
      ],
    })
    const plan = buildImportPlan(col, null)
    const [health, login] = plan.endpoints
    expect(filterImportPlan(plan, new Set([health._id])).changes.map((c) => c.subject)).toEqual(['Health'])
    expect(filterImportPlan(plan, new Set([login._id])).changes.map((c) => c.subject)).toEqual(['Auth', 'Login'])
  })
})

// ── planCounts ────────────────────────────────────────────────────────────────

describe('planCounts', () => {
  it('returns zero counts for an empty plan', () => {
    const plan = buildImportPlan(makeCollection(), null)
    expect(planCounts(plan)).toEqual({ folders: 0, endpoints: 0, examples: 0, variables: 0 })
  })

  it('counts collection, environment and globals variables together', () => {
    const col = makeCollection({ variable: [{ key: 'k', value: 'v' }] })
    const env = makeEnvFile('Env', [{ key: 'host', value: 'x' }])
    const globals = { _postman_variable_scope: 'globals', values: [{ key: 'g', value: 'v' }] }
    const plan = buildImportPlan(col, [env, makeEnvFile('Other', [{ key: 'host', value: 'y' }]), globals])
    expect(planCounts(plan).variables).toBe(4)
  })

  it('sums examples across all endpoints', () => {
    const col = makeCollection({
      item: [
        {
          name: 'Ep1', request: { method: 'GET', url: { raw: '/a' } },
          response: [{ name: 'Ex1', code: 200 }],
        },
        {
          name: 'Ep2', request: { method: 'POST', url: { raw: '/b' } },
          response: [{ name: 'Ex2', code: 201 }, { name: 'Ex3', code: 422 }],
        },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(planCounts(plan).examples).toBe(3)
  })
})

// ── allEndpointIds / filterImportPlan ───────────────────────────────────────────

describe('allEndpointIds', () => {
  it('returns every endpoint _id in the plan', () => {
    const col = makeCollection({
      item: [
        { name: 'Ep1', request: { method: 'GET', url: { raw: '/a' } } },
        { name: 'Ep2', request: { method: 'GET', url: { raw: '/b' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(allEndpointIds(plan)).toEqual(new Set(plan.endpoints.map((e) => e._id)))
    expect(allEndpointIds(plan).size).toBe(2)
  })
})

describe('filterImportPlan', () => {
  it('keeps only the selected endpoints', () => {
    const col = makeCollection({
      item: [
        { name: 'Ep1', request: { method: 'GET', url: { raw: '/a' } } },
        { name: 'Ep2', request: { method: 'GET', url: { raw: '/b' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    const [kept] = plan.endpoints

    const filtered = filterImportPlan(plan, new Set([kept._id]))

    expect(filtered.endpoints).toEqual([kept])
  })

  it('drops a folder entirely when none of its endpoints are selected', () => {
    const col = makeCollection({
      item: [
        { name: 'Auth', item: [{ name: 'Login', request: { method: 'POST', url: { raw: '/login' } } }] },
        { name: 'Ep2', request: { method: 'GET', url: { raw: '/b' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    const rootEndpoint = plan.endpoints.find((e) => e.folderId === null)!

    const filtered = filterImportPlan(plan, new Set([rootEndpoint._id]))

    expect(filtered.folders).toEqual([])
    expect(filtered.endpoints).toEqual([rootEndpoint])
  })

  it('keeps the whole ancestor chain for a selected endpoint nested several folders deep', () => {
    const col = makeCollection({
      item: [
        {
          name: 'Outer',
          item: [
            {
              name: 'Inner',
              item: [{ name: 'Deep', request: { method: 'GET', url: { raw: '/deep' } } }],
            },
          ],
        },
      ],
    })
    const plan = buildImportPlan(col, null)
    const deepEndpoint = plan.endpoints[0]

    const filtered = filterImportPlan(plan, new Set([deepEndpoint._id]))

    expect(filtered.folders.map((f) => f.name).sort()).toEqual(['Inner', 'Outer'])
  })

  it('keeps a shared ancestor folder when a sibling subfolder still has a selected endpoint', () => {
    const col = makeCollection({
      item: [
        {
          name: 'Root',
          item: [
            { name: 'KeepMe', item: [{ name: 'A', request: { method: 'GET', url: { raw: '/a' } } }] },
            { name: 'DropMe', item: [{ name: 'B', request: { method: 'GET', url: { raw: '/b' } } }] },
          ],
        },
      ],
    })
    const plan = buildImportPlan(col, null)
    const keepEndpoint = plan.endpoints.find((e) => e.name === 'A')!

    const filtered = filterImportPlan(plan, new Set([keepEndpoint._id]))

    expect(filtered.folders.map((f) => f.name).sort()).toEqual(['KeepMe', 'Root'])
    expect(filtered.endpoints).toEqual([keepEndpoint])
  })

  it('returns an otherwise-unchanged plan when everything is selected', () => {
    const col = makeCollection({
      item: [{ name: 'Ep1', request: { method: 'GET', url: { raw: '/a' } } }],
    })
    const plan = buildImportPlan(col, null)

    expect(filterImportPlan(plan, allEndpointIds(plan))).toEqual(plan)
  })
})

// ── executeImport ─────────────────────────────────────────────────────────────

describe('executeImport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(createProject).mockResolvedValue({
      id: PROJ_ID, name: 'My API', description: null,
      base_url: null, default_auth_type: 'none', default_auth_config: null,
      my_role: 'owner', my_can_edit: true, is_official: false, owner_name: 'Test User', member_count: 1, is_verified: false,
      created_at: '', updated_at: '',
    })
    vi.mocked(createFolder).mockResolvedValue({
      id: FOLDER_ID, project_id: PROJ_ID, parent_id: null, name: 'Auth',
      order: 0, created_at: '', updated_at: '',
    })
    vi.mocked(createEndpoint).mockResolvedValue({
      id: EP_ID, project_id: PROJ_ID, folder_id: null, resource_id: null, response_shape: 'single' as const, response_wrapped: false, request_schema_id: null,
      order: 0, method: 'GET', path: '/users', name: 'Get Users', description: null,
      auth_type: 'none', auth_config: null, query_params: null, headers: null, body: null, body_mode: null, path_params: null, is_local: false, source: null, created_at: '', updated_at: '',
    })
    vi.mocked(createDTO).mockResolvedValue({
      id: DTO_ID, endpoint_id: EP_ID, description: null,
      used_by_count: 1, used_by: null, created_at: '', updated_at: '',
    })
    vi.mocked(createBatchFieldsForDTO).mockResolvedValue([])
    vi.mocked(createResource).mockResolvedValue({
      id: RESOURCE_ID, project_id: PROJ_ID, parent_id: null, name: 'GetItemsResource',
      description: null, source: null, created_at: '', updated_at: '',
    })
    vi.mocked(createBatchFieldsForResource).mockResolvedValue([{
      id: 'field-2', fieldable_id: RESOURCE_ID, fieldable_type: 'resource', name: 'id',
      type: 'integer', required: false, nullable: false, default_value: null,
      example: null, description: null, enum_values: null, enum_labels: null, sample_value: null, alternatives: null, resource_id: null, created_at: '', updated_at: '',
    }])
    vi.mocked(updateEndpoint).mockResolvedValue({
      id: EP_ID, project_id: PROJ_ID, folder_id: null, resource_id: RESOURCE_ID, response_shape: 'single' as const, response_wrapped: false, request_schema_id: null,
      order: 0, method: 'GET', path: '/users', name: 'Get Users', description: null,
      auth_type: 'none', auth_config: null, query_params: null, headers: null, body: null, body_mode: null, path_params: null, is_local: false, source: null, created_at: '', updated_at: '',
    })
    vi.mocked(createExample).mockResolvedValue({
      id: 'ex-1', endpoint_id: EP_ID, name: 'Success', request_method: null, request_url: null,
      request_headers: null, request_query_params: null, request_body: null, response_status_code: 200,
      response_body: null, response_headers: null, response_body_text: null, contract_snapshot: null, generated: false, order: 0, created_at: '', updated_at: '',
    })
    vi.mocked(createEnvironment).mockResolvedValue({
      id: ENV_ID, project_id: PROJ_ID, name: 'Prod', is_active: false, is_local: false, expires_at: null,
      created_at: '', updated_at: '',
    })
    vi.mocked(createEnvironmentVariable).mockResolvedValue({
      id: 'ev-1', environment_id: ENV_ID, key: 'host', value: 'x',
      created_at: '', updated_at: '',
    })
    vi.mocked(createProjectVariable).mockResolvedValue({
      id: 'pv-1', project_id: PROJ_ID, key: 'base', value: 'y',
      created_at: '', updated_at: '',
    })
    vi.mocked(listProjectVariables).mockResolvedValue([])
    vi.mocked(listEnvironments).mockResolvedValue([])
    vi.mocked(listEnvironmentVariables).mockResolvedValue([])
    vi.mocked(listGlobalVariables).mockResolvedValue([])
    vi.mocked(listFolders).mockResolvedValue([])
  })

  describe('a save the backend refuses names the request and the field', () => {
    const refusal = (field: string, message: string) => new ApiError(422, { message, errors: { [field]: [message] } })
    const oneRequest = () => buildImportPlan(makeCollection({ item: [{ name: 'Create order', request: { method: 'POST', url: { raw: '/orders' } } }] }), null)

    it('says a request has no URL, not "The path field is required"', async () => {
      vi.mocked(createEndpoint).mockRejectedValue(refusal('path', 'The path field is required.'))
      await expect(executeImport(oneRequest(), { mode: 'new', name: 'P' }, () => {})).rejects.toThrow('Request "Create order" has no URL.')
    })

    it('says an example has no name, naming its request', async () => {
      const plan = buildImportPlan(makeCollection({
        item: [{ name: 'Create order', request: { method: 'POST', url: { raw: '/orders' } }, response: [{ name: 'Created', code: 201, body: '{}' }] }],
      }), null)
      vi.mocked(createExample).mockRejectedValue(refusal('name', 'The name field is required.'))
      await expect(executeImport(plan, { mode: 'new', name: 'P' }, () => {})).rejects.toThrow('Example "Created" of request "Create order" has no name.')
    })

    it('quotes the backend\'s reason when a value is refused rather than missing', async () => {
      vi.mocked(createEndpoint).mockRejectedValue(refusal('path', 'The path field must not be greater than 2048 characters.'))
      await expect(executeImport(oneRequest(), { mode: 'new', name: 'P' }, () => {})).rejects.toThrow(
        'Request "Create order" has a URL the app can\'t take: The path field must not be greater than 2048 characters.',
      )
    })

    it('names the request for a failure that is not a validation error', async () => {
      vi.mocked(createEndpoint).mockRejectedValue(new Error('Network down'))
      await expect(executeImport(oneRequest(), { mode: 'new', name: 'P' }, () => {})).rejects.toThrow('Request "Create order" couldn\'t be imported: Network down')
    })

    it('names the body field the batch refused, not the word "fields"', async () => {
      const plan = buildImportPlan(makeCollection({
        item: [{ name: 'Create order', request: { method: 'POST', url: { raw: '/orders' }, body: { mode: 'raw', raw: '{"a":1,"b":2}' } } }],
      }), null)
      vi.mocked(createBatchFieldsForDTO).mockRejectedValue(
        refusal('fields.1.name', 'The fields.1.name field must not be greater than 255 characters.'),
      )
      await expect(executeImport(plan, { mode: 'new', name: 'P' }, () => {})).rejects.toThrow(
        'Body field "b" of request "Create order" has a name the app can\'t take: The name field must not be greater than 255 characters.',
      )
    })

    it('names the folder for a folder the backend refuses', async () => {
      const plan = buildImportPlan(makeCollection({
        item: [{ name: 'Auth', item: [{ name: 'Login', request: { method: 'POST', url: { raw: '/login' } } }] }],
      }), null)
      vi.mocked(createFolder).mockRejectedValue(refusal('name', 'The name field is required.'))
      await expect(executeImport(plan, { mode: 'new', name: 'P' }, () => {})).rejects.toThrow('Folder "Auth" has no name.')
    })

    it('never sends an empty path', async () => {
      const plan = buildImportPlan(makeCollection({ item: [{ name: 'Root', request: { method: 'GET', url: { raw: '' } } }] }), null)
      plan.endpoints[0].path = ''
      await executeImport(plan, { mode: 'new', name: 'P' }, () => {})
      expect(vi.mocked(createEndpoint).mock.calls[0][1].path).toBe('/')
    })
  })

  it('calls createProject with destination name for new mode', async () => {
    const plan = buildImportPlan(makeCollection(), null)
    await executeImport(plan, { mode: 'new', name: 'Renamed' }, () => {})
    expect(createProject).toHaveBeenCalledWith({ name: 'Renamed', base_url: null })
  })

  it("gives a new project the collection's description, and leaves an existing project's alone", async () => {
    const plan = buildImportPlan(makeCollection({ info: { name: 'My API', schema: V21_SCHEMA, description: 'All about books' } }), null)
    await executeImport(plan, { mode: 'new', name: 'Renamed' }, () => {})
    expect(createProject).toHaveBeenCalledWith({ name: 'Renamed', description: 'All about books', base_url: null })

    const result = await executeImport(plan, { mode: 'existing', projectId: PROJ_ID }, () => {})
    expect(updateProject).not.toHaveBeenCalled()
    expect(result.changes).toContainEqual(
      { group: 'dropped', what: IMPORT_CHANGE_TEXT.collectionDescription, subject: 'My API', endpointId: null, folderId: null },
    )
  })

  it('writes a baseUrl collection variable to project.base_url, not to a project variable (baseUrl is reserved)', async () => {
    const col = makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://api.example.com/v1' }],
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/v1/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Renamed' }, () => {})
    expect(createProject).toHaveBeenCalledWith({ name: 'Renamed', base_url: 'https://api.example.com/v1' })
    expect(createProjectVariable).not.toHaveBeenCalled()
  })

  it("makes a mappable collection-root auth the new project's Default Auth, and its inheritors 'inherit'", async () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
      item: [
        { name: 'Inherits', request: { method: 'GET', url: { raw: '/a' } } },
        { name: 'Opts Out', request: { method: 'GET', url: { raw: '/b' }, auth: { type: 'noauth' } } },
        {
          name: 'Admin',
          auth: { type: 'basic', basic: [{ key: 'username', value: 'root' }] },
          item: [{ name: 'Folder Auth', request: { method: 'GET', url: { raw: '/c' } } }],
        },
      ],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'P' }, () => {})
    expect(createProject).toHaveBeenCalledWith({
      name: 'P',
      base_url: null,
      default_auth_type: 'bearer',
      default_auth_config: { type: 'bearer', token: '{{token}}' },
    })
    const calls = vi.mocked(createEndpoint).mock.calls.map(([, payload]) => [payload.name, payload.auth_type, payload.auth_config])
    expect(calls).toEqual([
      ['Inherits', 'inherit', null],
      ['Opts Out', 'none', null],
      ['Folder Auth', 'basic', { type: 'basic', username: 'root', password: '' }],
    ])
  })

  it('keeps the copied collection auth on each endpoint when importing into an existing project', async () => {
    const col = makeCollection({
      auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
      item: [{ name: 'Inherits', request: { method: 'GET', url: { raw: '/a' } } }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'existing', projectId: 'existing-proj' }, () => {})
    expect(createEndpoint).toHaveBeenCalledWith('existing-proj', expect.objectContaining({
      auth_type: 'bearer',
      auth_config: { type: 'bearer', token: '{{token}}' },
    }))
  })

  it('does not template base_url (snake_case) — it never feeds resolveBaseUrl, so the literal is fine', async () => {
    const col = makeCollection({
      variable: [{ key: 'base_url', value: 'https://api.example.com/api' }],
      item: [{ name: 'Get Users', request: { method: 'GET', url: { raw: 'https://api.example.com/api/users' } } }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Renamed' }, () => {})
    expect(createProject).toHaveBeenCalledWith({ name: 'Renamed', base_url: 'https://api.example.com/api' })
  })

  it("saves a test script's Extractions rules on the endpoint it created (UX-import-token-script)", async () => {
    const col = makeCollection({
      item: [
        { name: 'Login', event: [{ listen: 'test', script: { exec: ["pm.environment.set('accessToken', pm.response.json().token);"] } }], request: { method: 'POST', url: { raw: '/login' } } },
        { name: 'Ping', request: { method: 'GET', url: { raw: '/ping' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'P' }, () => {})
    expect(updateEndpoint).toHaveBeenCalledTimes(1)
    expect(updateEndpoint).toHaveBeenCalledWith(EP_ID, { chain_rules: [{ json_path: 'token', variable_key: 'accessToken', scope: 'env' }] })
  })

  it('skips createProject in existing mode and uses provided projectId', async () => {
    const plan = buildImportPlan(makeCollection(), null)
    const result = await executeImport(plan, { mode: 'existing', projectId: 'existing-proj' }, () => {})
    expect(createProject).not.toHaveBeenCalled()
    expect(result.projectId).toBe('existing-proj')
  })

  describe('skipDuplicateEndpoints', () => {
    function existingFolder(id: string, name: string, parentId: string | null = null, order = 0) {
      return { id, project_id: 'existing-proj', parent_id: parentId, name, order, created_at: '', updated_at: '' }
    }
    function existingEndpoint(id: string, name: string | null, folderId: string | null) {
      return {
        id, project_id: 'existing-proj', folder_id: folderId, resource_id: null, response_shape: 'single' as const, response_wrapped: false, request_schema_id: null,
        order: 0, method: 'GET' as const, path: '/x', name, description: null,
        auth_type: 'none' as const, auth_config: null, query_params: null, headers: null, body: null,
        body_mode: null, path_params: null, is_local: false, source: null, created_at: '', updated_at: '',
      }
    }
    const collection = makeCollection({
      item: [
        { name: 'Health', request: { method: 'GET', url: { raw: '/health' } } },
        { name: 'Status', request: { method: 'GET', url: { raw: '/status' } } },
        {
          name: 'Users',
          item: [
            { name: 'List Users', request: { method: 'GET', url: { raw: '/users' } } },
            { name: 'Create User', request: { method: 'POST', url: { raw: '/users' } } },
            {
              name: 'Admin',
              item: [{ name: 'List Users', request: { method: 'GET', url: { raw: '/admin/users' } } }],
            },
          ],
        },
        {
          name: 'Orders',
          item: [{ name: 'List Orders', request: { method: 'GET', url: { raw: '/orders' } } }],
        },
      ],
    })

    beforeEach(() => {
      vi.mocked(listFolders).mockResolvedValue([existingFolder('ex-users', 'Users')])
      vi.mocked(listEndpoints).mockResolvedValue([
        existingEndpoint('ex-1', 'Health', null),
        existingEndpoint('ex-2', 'List Users', 'ex-users'),
        existingEndpoint('ex-3', null, null),
      ])
      vi.mocked(listProjectVariables).mockResolvedValue([])
      let n = 0
      vi.mocked(createFolder).mockImplementation(async (_projectId, payload) =>
        existingFolder(`new-fold-${++n}`, payload.name, payload.parent_id ?? null),
      )
    })

    it('skips endpoints with the same name and folder path, and reuses the matching folder', async () => {
      const plan = buildImportPlan(collection, null)
      const result = await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )

      expect(listFolders).toHaveBeenCalledWith('existing-proj')
      expect(listEndpoints).toHaveBeenCalledWith('existing-proj')
      // "Users" already exists at the root → reused; "Orders" (depth 0) then "Admin" (under
      // the reused "Users") are created new, so the same-named "Admin > List Users" still imports.
      const folderCalls = vi.mocked(createFolder).mock.calls.map(([, p]) => [p.name, p.parent_id])
      expect(folderCalls).toEqual([['Orders', null], ['Admin', 'ex-users']])
      const created = vi.mocked(createEndpoint).mock.calls.map(([, p]) => [p.name, p.folder_id])
      expect(created).toEqual([
        ['Status', null],
        ['Create User', 'ex-users'],
        ['List Users', 'new-fold-2'],
        ['List Orders', 'new-fold-1'],
      ])
      expect(result.skippedEndpointCount).toBe(2)
      expect(result.endpointCount).toBe(4)
      expect(result.folderCount).toBe(2)
    })

    it('reports the skip as a progress step and keeps the step total exact', async () => {
      const plan = buildImportPlan(collection, null)
      const steps: Array<[string, number, number]> = []
      await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        (label, done, total) => steps.push([label, done, total]),
        { createResources: false, skipDuplicateEndpoints: true },
      )
      expect(steps[0][0]).toBe('Skipped 2 duplicate endpoints')
      const last = steps[steps.length - 1]
      expect(last[1]).toBe(last[2])
    })

    it("leaves a skipped duplicate's changes out of the result's report", async () => {
      vi.mocked(listEndpoints).mockResolvedValue([existingEndpoint('ex-1', 'Health', null)])
      const plan = buildImportPlan(makeCollection({
        item: [
          { name: 'Health', request: { method: 'HEAD', url: { raw: '/health' } } },
          { name: 'Preflight', request: { method: 'OPTIONS', url: { raw: '/books' } } },
        ],
      }), null)
      const result = await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      expect(result.changes.map((c) => c.subject)).toEqual(['Preflight'])
    })

    it('matches names ignoring surrounding whitespace, like the backend stores them', async () => {
      vi.mocked(listEndpoints).mockResolvedValue([existingEndpoint('ex-1', 'Status', null)])
      const plan = buildImportPlan(makeCollection({
        item: [{ name: '  Status ', request: { method: 'GET', url: { raw: '/status' } } }],
      }), null)
      const result = await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      expect(createEndpoint).not.toHaveBeenCalled()
      expect(result.skippedEndpointCount).toBe(1)
      expect(result.firstEndpointId).toBeNull()
    })

    it('reuses a nested chain of existing folders without creating any', async () => {
      vi.mocked(listFolders).mockResolvedValue([
        existingFolder('ex-users', 'Users'),
        existingFolder('ex-admin', 'Admin', 'ex-users'),
      ])
      vi.mocked(listEndpoints).mockResolvedValue([existingEndpoint('ex-1', 'List Users', 'ex-admin')])
      const plan = buildImportPlan(makeCollection({
        item: [{
          name: 'Users',
          item: [{
            name: 'Admin',
            item: [
              { name: 'List Users', request: { method: 'GET', url: { raw: '/admin/users' } } },
              { name: 'Ban User', request: { method: 'POST', url: { raw: '/admin/ban' } } },
            ],
          }],
        }],
      }), null)
      const result = await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      expect(createFolder).not.toHaveBeenCalled()
      expect(vi.mocked(createEndpoint).mock.calls.map(([, p]) => [p.name, p.folder_id])).toEqual([['Ban User', 'ex-admin']])
      expect(result.skippedEndpointCount).toBe(1)
      expect(result.folderCount).toBe(0)
    })

    it('keeps project variables the project already has instead of re-creating them (the backend 422s on a repeated key)', async () => {
      vi.mocked(listProjectVariables).mockResolvedValue([
        { id: 'pv-ex', project_id: 'existing-proj', key: 'token', value: 'kept', created_at: '', updated_at: '' },
      ])
      const plan = buildImportPlan(makeCollection({
        variable: [{ key: 'token', value: 'from-collection' }, { key: 'userId', value: '7' }],
        item: [{ name: 'Status', request: { method: 'GET', url: { raw: '/status' } } }],
      }), null)
      const result = await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      expect(createProjectVariable).toHaveBeenCalledTimes(1)
      expect(createProjectVariable).toHaveBeenCalledWith('existing-proj', { key: 'userId', value: '7' })
      expect(result.variableCount).toBe(1)
    })

    it('imports everything, without reading the project, when the option is off', async () => {
      const plan = buildImportPlan(collection, null)
      const result = await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: false },
      )
      expect(listEndpoints).not.toHaveBeenCalled()
      expect(createEndpoint).toHaveBeenCalledTimes(6)
      expect(result.skippedEndpointCount).toBe(0)
    })

    it('ignores the option for a new project', async () => {
      const plan = buildImportPlan(collection, null)
      await executeImport(plan, { mode: 'new', name: 'P' }, () => {}, { createResources: false, skipDuplicateEndpoints: true })
      expect(listEndpoints).not.toHaveBeenCalled()
      expect(createEndpoint).toHaveBeenCalledTimes(6)
    })

    it('passes the plan sibling order for every created folder', async () => {
      const plan = buildImportPlan(collection, null)
      await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      // plan.folders order (folders only, in buildImportPlan's output order):
      // 0: Users (root)
      // 1: Orders (root)
      // 2: Admin (child of Users)
      // "Users" already exists and is reused (ex-users), so createFolder is called for:
      // Orders (root, index 1 among roots) → planOrder 1 + baseOrder 1 (existing Users at root order 0) = 2
      // Admin (child of Users, index 0 among Users' children) → order 0
      const folderCalls = vi.mocked(createFolder).mock.calls.map(([, p]) => [p.name, p.parent_id, p.order])
      expect(folderCalls).toEqual([
        ['Orders', null, 2],
        ['Admin', 'ex-users', 0],
      ])
    })

    it('starts folder order after existing siblings when skipDuplicateEndpoints is off', async () => {
      // Existing root folders at orders 0 and 1
      vi.mocked(listFolders).mockImplementation(async () => [
        existingFolder('ex-root-a', 'Root A', null, 0),
        existingFolder('ex-root-b', 'Root B', null, 1),
      ])
      vi.mocked(listEndpoints).mockResolvedValue([])
      vi.mocked(listProjectVariables).mockResolvedValue([])
      vi.mocked(createFolder).mockImplementation(async (_projectId, payload) =>
        existingFolder(`new-fold-${Date.now()}`, payload.name, payload.parent_id ?? null),
      )
      const plan = buildImportPlan(collection, null)
      await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: false },
      )
      // plan.folders: Users (root), Orders (root), Admin (child of Users)
      // Existing root max order = 1 (Root B) → baseOrder 2
      // Users is new at root, planOrder 0 + baseOrder 2 = 2
      // Orders is new at root, planOrder 1 + baseOrder 2 = 3
      // Admin is child of Users (new folder), planOrder 0 + baseOrder 0 = 0
      const folderCalls = vi.mocked(createFolder).mock.calls.map(([, p]) => [p.name, p.parent_id, p.order])
      expect(folderCalls).toEqual([
        ['Users', null, 2],
        ['Orders', null, 3],
        ['Admin', expect.any(String), 0],
      ])
    })

    it('starts subfolder order after existing children of a reused folder', async () => {
      // Existing: Users (root, order 0) with a different child, Settings (order 0), so Admin is new
      vi.mocked(listFolders).mockImplementation(async () => [
        existingFolder('ex-users', 'Users', null, 0),
        existingFolder('ex-settings', 'Settings', 'ex-users', 0),
      ])
      vi.mocked(listEndpoints).mockResolvedValue([])
      vi.mocked(listProjectVariables).mockResolvedValue([])
      vi.mocked(createFolder).mockImplementation(async (_projectId, payload) =>
        existingFolder(`new-fold-${Date.now()}`, payload.name, payload.parent_id ?? null),
      )
      const plan = buildImportPlan(collection, null)
      await executeImport(
        plan,
        { mode: 'existing', projectId: 'existing-proj' },
        () => {},
        { createResources: false, skipDuplicateEndpoints: true },
      )
      // plan.folders: Users (root, reused), Orders (root), Admin (child of Users)
      // Users is reused (ex-users at root order 0) → baseOrder for root = 1
      // Orders is new at root, planOrder 1 + baseOrder 1 = 2
      // Admin is new under the reused Users; its only existing sibling is Settings (order 0)
      // → planOrder 0 + baseOrder 1 = 1
      const folderCalls = vi.mocked(createFolder).mock.calls.map(([, p]) => [p.name, p.parent_id, p.order])
      expect(folderCalls).toEqual([
        ['Orders', null, 2],
        ['Admin', 'ex-users', 1],
      ])
    })
  })

  it('creates folders sorted by depth (parent before child)', async () => {
    const col = makeCollection({
      item: [{
        name: 'Root', item: [{
          name: 'Child', item: [{ name: 'Ep', request: { method: 'GET', url: { raw: '/x' } } }],
        }],
      }],
    })
    const plan = buildImportPlan(col, null)

    const folderCallArgs: Array<[string, unknown]> = []
    vi.mocked(createFolder).mockImplementation(async (projectId, payload) => {
      folderCallArgs.push([projectId, payload])
      return { id: `fold-${folderCallArgs.length}`, project_id: projectId, parent_id: null, name: '', order: 0, created_at: '', updated_at: '' }
    })

    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})

    const [firstCall, secondCall] = folderCallArgs
    expect((firstCall[1] as { name: string }).name).toBe('Root')
    expect((secondCall[1] as { name: string; parent_id: string | null }).parent_id).toBe('fold-1')
  })

  it('resolves nested folder parent_id to API id', async () => {
    const col = makeCollection({
      item: [{
        name: 'Parent', item: [{
          name: 'Child', item: [{ name: 'Ep', request: { method: 'GET', url: { raw: '/x' } } }],
        }],
      }],
    })
    const plan = buildImportPlan(col, null)

    let parentApiId: string | null = null
    let childParentId: string | null = null

    vi.mocked(createFolder).mockImplementationOnce(async () => {
      parentApiId = 'api-parent-id'
      return { id: parentApiId, project_id: PROJ_ID, parent_id: null, name: 'Parent', order: 0, created_at: '', updated_at: '' }
    })
    vi.mocked(createFolder).mockImplementationOnce(async (_, payload) => {
      childParentId = (payload as { parent_id: string | null }).parent_id
      return { id: 'api-child-id', project_id: PROJ_ID, parent_id: parentApiId, name: 'Child', order: 0, created_at: '', updated_at: '' }
    })

    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(childParentId).toBe('api-parent-id')
  })

  it('creates same-depth sibling folders concurrently, not one sequential await at a time', async () => {
    const col = makeCollection({
      item: [
        { name: 'Sib A', item: [{ name: 'Ep A', request: { method: 'GET', url: { raw: '/a' } } }] },
        { name: 'Sib B', item: [{ name: 'Ep B', request: { method: 'GET', url: { raw: '/b' } } }] },
        { name: 'Sib C', item: [{ name: 'Ep C', request: { method: 'GET', url: { raw: '/c' } } }] },
      ],
    })
    const plan = buildImportPlan(col, null)

    let inFlight = 0
    let maxConcurrent = 0
    let created = 0
    vi.mocked(createFolder).mockImplementation(async (projectId, payload) => {
      inFlight++
      maxConcurrent = Math.max(maxConcurrent, inFlight)
      await Promise.resolve()
      inFlight--
      created++
      return {
        id: `fold-${created}`,
        project_id: projectId,
        parent_id: (payload as { parent_id: string | null }).parent_id,
        name: (payload as { name: string }).name,
        order: 0,
        created_at: '',
        updated_at: '',
      }
    })

    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})

    expect(maxConcurrent).toBe(3)
    expect(createFolder).toHaveBeenCalledTimes(3)
  })

  it('resolves each sibling folder to its own parent when siblings at the same depth have different parents', async () => {
    const col = makeCollection({
      item: [
        { name: 'Parent 1', item: [{ name: 'Child 1', item: [{ name: 'Ep1', request: { method: 'GET', url: { raw: '/1' } } }] }] },
        { name: 'Parent 2', item: [{ name: 'Child 2', item: [{ name: 'Ep2', request: { method: 'GET', url: { raw: '/2' } } }] }] },
      ],
    })
    const plan = buildImportPlan(col, null)

    vi.mocked(createFolder).mockImplementation(async (projectId, payload) => {
      const name = (payload as { name: string }).name
      return {
        id: `api-${name.replace(/\s+/g, '-')}`,
        project_id: projectId,
        parent_id: (payload as { parent_id: string | null }).parent_id,
        name,
        order: 0,
        created_at: '',
        updated_at: '',
      }
    })

    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})

    const childCalls = vi.mocked(createFolder).mock.calls.filter(
      ([, payload]) => (payload as { name: string }).name.startsWith('Child'),
    )
    expect(childCalls).toHaveLength(2)
    const child1 = childCalls.find(([, p]) => (p as { name: string }).name === 'Child 1')
    const child2 = childCalls.find(([, p]) => (p as { name: string }).name === 'Child 2')
    expect((child1![1] as { parent_id: string | null }).parent_id).toBe('api-Parent-1')
    expect((child2![1] as { parent_id: string | null }).parent_id).toBe('api-Parent-2')
  })

  it('creates endpoint with correct method and path', async () => {
    const col = makeCollection({
      item: [{ name: 'List', request: { method: 'GET', url: { raw: '/items' } } }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createEndpoint).toHaveBeenCalledWith(PROJ_ID, expect.objectContaining({
      method: 'GET',
      path: '/items',
      name: 'List',
    }))
  })

  it('passes the extracted bearer auth_config and endpoint-level headers through to createEndpoint (F-O3)', async () => {
    const col = makeCollection({
      item: [{
        name: 'List',
        request: {
          method: 'GET',
          url: { raw: '/items' },
          auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
          header: [{ key: 'X-Tenant-Id', value: 'acme' }],
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createEndpoint).toHaveBeenCalledWith(PROJ_ID, expect.objectContaining({
      auth_type: 'bearer',
      auth_config: { type: 'bearer', token: '{{token}}' },
      headers: [{ key: 'X-Tenant-Id', value: 'acme', enabled: true }],
    }))
  })

  it('passes the imported form body and body_mode through to createEndpoint', async () => {
    const col = makeCollection({
      item: [{
        name: 'Upload',
        request: {
          method: 'POST',
          url: { raw: '/upload' },
          body: { mode: 'formdata', formdata: [{ key: 'label', value: 'photo' }] },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createEndpoint).toHaveBeenCalledWith(PROJ_ID, expect.objectContaining({
      body_mode: 'urlencoded',
      body: 'label=photo',
    }))
  })

  it('passes path_params through to createEndpoint', async () => {
    const col = makeCollection({
      item: [{
        name: 'Add Item',
        request: {
          method: 'POST',
          url: { raw: '/cart/:cart/items', variable: [{ key: 'cart', value: '{{cartId}}' }] },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createEndpoint).toHaveBeenCalledWith(PROJ_ID, expect.objectContaining({
      path_params: { cart: '{{cartId}}' },
    }))
  })

  it('skips DTO creation when endpoint has no body fields', async () => {
    const col = makeCollection({
      item: [{ name: 'Get', request: { method: 'GET', url: { raw: '/items' } } }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createDTO).not.toHaveBeenCalled()
  })

  it('creates DTO and one field per body key', async () => {
    const col = makeCollection({
      item: [{
        name: 'Create', request: {
          method: 'POST', url: { raw: '/items' },
          body: { mode: 'raw', raw: JSON.stringify({ name: 'x', qty: 1 }) },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createDTO).toHaveBeenCalledTimes(1)
    expect(createBatchFieldsForDTO).toHaveBeenCalledTimes(1)
    expect(createBatchFieldsForDTO).toHaveBeenCalledWith(DTO_ID, [
      { name: 'name', type: 'string', required: false },
      { name: 'qty', type: 'integer', required: false },
    ])
  })

  it('creates DTO fields in chunks of at most 100', async () => {
    const body: Record<string, string> = {}
    for (let i = 0; i < 101; i++) body[`key${i}`] = 'v'
    const col = makeCollection({
      item: [{
        name: 'Create', request: {
          method: 'POST', url: { raw: '/items' },
          body: { mode: 'raw', raw: JSON.stringify(body) },
        },
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createDTO).toHaveBeenCalledTimes(1)
    const calls = vi.mocked(createBatchFieldsForDTO).mock.calls
    expect(calls).toHaveLength(2)
    expect(calls[0][0]).toBe(DTO_ID)
    expect(calls[0][1]).toHaveLength(100)
    expect(calls[0][1][0]).toEqual({ name: 'key0', type: 'string', required: false })
    expect(calls[1][0]).toBe(DTO_ID)
    expect(calls[1][1]).toHaveLength(1)
    expect(calls[1][1][0]).toEqual({ name: 'key100', type: 'string', required: false })
  })

  it('creates examples for each saved response', async () => {
    const col = makeCollection({
      item: [{
        name: 'Get', request: { method: 'GET', url: { raw: '/items' } },
        response: [
          { name: 'OK', code: 200, body: null },
          { name: 'NotFound', code: 404, body: null },
        ],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createExample).toHaveBeenCalledTimes(2)
  })

  it('carries the captured originalRequest (method/url/headers/body) onto the example', async () => {
    const col = makeCollection({
      item: [{
        name: 'Create', request: { method: 'POST', url: { raw: '/items' } },
        response: [{
          name: 'Created',
          code: 201,
          body: JSON.stringify({ id: 1 }),
          originalRequest: {
            method: 'POST',
            url: { raw: '/items' },
            header: [
              { key: 'X-Trace-Id', value: 'abc123' },
              { key: 'X-Disabled', value: 'nope', disabled: true },
            ],
            body: { mode: 'raw', raw: JSON.stringify({ name: 'widget' }) },
          },
        }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createExample).toHaveBeenCalledWith(EP_ID, expect.objectContaining({
      request_method: 'POST',
      request_url: '/items',
      request_headers: { 'X-Trace-Id': 'abc123' },
      request_body: { name: 'widget' },
    }))
  })

  it('writes each example with its response headers, text body and collection order', async () => {
    const col = makeCollection({
      item: [{
        name: 'List', request: { method: 'GET', url: { raw: '/items' } },
        response: [
          { name: 'OK', code: 200, body: '{"id":1}' },
          { name: 'Rate limited', code: 429, body: 'Slow down', header: [{ key: 'Retry-After', value: '30' }] },
        ],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createExample).toHaveBeenNthCalledWith(1, EP_ID, expect.objectContaining({
      name: 'OK', response_body: { id: 1 }, response_body_text: null, response_headers: null, order: 0,
    }))
    expect(createExample).toHaveBeenNthCalledWith(2, EP_ID, expect.objectContaining({
      name: 'Rate limited', response_body: null, response_body_text: 'Slow down', response_headers: { 'Retry-After': '30' }, order: 1,
    }))
  })

  it('falls back to the item-level request when a response has no originalRequest of its own', async () => {
    const col = makeCollection({
      item: [{
        name: 'Create', request: {
          method: 'POST', url: { raw: '/items' },
          header: [{ key: 'Authorization', value: 'Bearer x' }],
          body: { mode: 'raw', raw: JSON.stringify({ name: 'widget' }) },
        },
        response: [{ name: 'Created', code: 201, body: null }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createExample).toHaveBeenCalledWith(EP_ID, expect.objectContaining({
      request_method: 'POST',
      request_url: '/items',
      request_headers: { Authorization: '[redacted]' },
      request_body: { name: 'widget' },
    }))
  })

  it('stores an example with a literal Authorization, Cookie and body password masked, and lists the request in What changes', async () => {
    const col = makeCollection({
      item: [
        {
          name: 'Login', request: {
            method: 'POST', url: { raw: '/login' },
            header: [
              { key: 'Authorization', value: 'Bearer LITERALTOKEN777' },
              { key: 'Cookie', value: 'sid=abc123456' },
              { key: 'X-Trace', value: '{{trace}}' },
              { key: 'Accept', value: 'application/json' },
            ],
            body: { mode: 'raw', raw: JSON.stringify({ user: 'ann', password: 'hunter2hunter2', token: '{{tok}}' }) },
          },
          response: [{ name: 'OK', code: 200, body: JSON.stringify({ id: 1, access_token: 'RESPONSETOKEN999' }) }],
        },
        { name: 'Plain', request: { method: 'GET', url: { raw: '/plain' } }, response: [{ name: 'OK', code: 200, body: '{"ok":true}' }] },
      ],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})

    const first = vi.mocked(createExample).mock.calls[0][1]
    expect(first.request_headers).toEqual({ Authorization: '[redacted]', Cookie: '[redacted]', 'X-Trace': '{{trace}}', Accept: 'application/json' })
    expect(first.request_body).toEqual({ user: 'ann', password: '[redacted]', token: '{{tok}}' })
    expect(first.response_body).toEqual({ id: 1, access_token: '[redacted]' })
    expect(JSON.stringify(vi.mocked(createExample).mock.calls)).not.toMatch(/LITERALTOKEN777|abc123456|hunter2hunter2|RESPONSETOKEN999/)

    // The preview's What changes box names the request that had something masked, and only that one.
    const masked = plan.changes.filter((change) => change.what === IMPORT_CHANGE_TEXT.maskedExamples)
    expect(masked.map((change) => change.subject)).toEqual(['Login'])
  })

  it('leaves an example with only {{variable}} credentials alone and adds no masked note', async () => {
    const col = makeCollection({
      item: [{
        name: 'Me', request: { method: 'GET', url: { raw: '/me' }, header: [{ key: 'Authorization', value: 'Bearer {{token}}' }] },
        response: [{ name: 'OK', code: 200, body: '{"ok":true}' }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(vi.mocked(createExample).mock.calls[0][1].request_headers).toEqual({ Authorization: 'Bearer {{token}}' })
    expect(plan.changes.some((change) => change.what === IMPORT_CHANGE_TEXT.maskedExamples)).toBe(false)
  })

  it('masks the query param the request auth writes, whatever its name, with its echo', async () => {
    const url = '/me?sig=LITERALSIGNATURE1&page=2'
    const col = makeCollection({
      item: [{
        name: 'Me',
        request: { method: 'GET', url: { raw: url }, auth: { type: 'apikey', apikey: [{ key: 'key', value: 'sig' }, { key: 'value', value: '{{sig}}' }, { key: 'in', value: 'query' }] } },
        response: [{ name: 'OK', code: 200, body: '{"sent":"LITERALSIGNATURE1"}', originalRequest: { method: 'GET', url: { raw: url } } }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    const stored = vi.mocked(createExample).mock.calls[0][1]
    expect(stored.request_url).toBe('/me?sig=[redacted]&page=2')
    expect(stored.response_body).toEqual({ sent: '[redacted]' })
    expect(plan.changes.some((change) => change.what === IMPORT_CHANGE_TEXT.maskedExamples)).toBe(true)
  })

  it('masks the auth’s query param when the file holds the API key as plain text', async () => {
    const url = '/weather?q=Cairo&appid=REALKEY123'
    const col = makeCollection({
      item: [{
        name: 'Weather',
        request: { method: 'GET', url: { raw: url }, auth: { type: 'apikey', apikey: [{ key: 'key', value: 'appid' }, { key: 'value', value: 'REALKEY123' }, { key: 'in', value: 'query' }] } },
        response: [{ name: 'OK', code: 200, body: '{"sent":"REALKEY123"}', originalRequest: { method: 'GET', url: { raw: url } } }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    const stored = vi.mocked(createExample).mock.calls[0][1]
    expect(stored.request_url).toBe('/weather?q=Cairo&appid=[redacted]')
    expect(stored.response_body).toEqual({ sent: '[redacted]' })
    expect(plan.changes.some((change) => change.what === IMPORT_CHANGE_TEXT.maskedExamples)).toBe(true)
  })

  it('keeps a {{variable}} query value in an example URL and masks a literal one', async () => {
    const url = '/me?api_key={{apiKey}}&token=LITERALURLTOKEN1&page=2'
    const col = makeCollection({
      item: [{
        name: 'Me', request: { method: 'GET', url: { raw: url } },
        response: [{ name: 'OK', code: 200, body: '{"ok":true}', originalRequest: { method: 'GET', url: { raw: url } } }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    const stored = vi.mocked(createExample).mock.calls[0][1].request_url
    expect(stored).toContain('api_key={{apiKey}}')
    expect(stored).toContain('token=[redacted]')
    expect(stored).not.toContain('LITERALURLTOKEN1')
  })

  it('skips resource creation when no example response has a JSON body', async () => {
    const col = makeCollection({
      item: [{
        name: 'Get', request: { method: 'GET', url: { raw: '/items' } },
        response: [{ name: 'OK', code: 200, body: null }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createResource).not.toHaveBeenCalled()
    expect(updateEndpoint).not.toHaveBeenCalled()
  })

  it('does not create a resource by default, even when an example has a JSON body', async () => {
    const col = makeCollection({
      item: [{
        name: 'Get Items', request: { method: 'GET', url: { raw: '/items' } },
        response: [{ name: 'Success', code: 200, body: JSON.stringify({ id: 1, name: 'x' }) }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createResource).not.toHaveBeenCalled()
    expect(updateEndpoint).not.toHaveBeenCalled()
  })

  it('creates a resource and fields from the first JSON example response, and links the endpoint, when createResources is on', async () => {
    const col = makeCollection({
      item: [{
        name: 'Get Items', request: { method: 'GET', url: { raw: '/items' } },
        response: [{ name: 'Success', code: 200, body: JSON.stringify({ id: 1, name: 'x' }) }],
      }],
    })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {}, { createResources: true })
    expect(createResource).toHaveBeenCalledWith(PROJ_ID, { name: 'Get Items' })
    expect(createBatchFieldsForResource).toHaveBeenCalledWith(RESOURCE_ID, [
      { name: 'id', type: 'integer', required: false },
      { name: 'name', type: 'string', required: false },
    ])
    expect(updateEndpoint).toHaveBeenCalledWith(EP_ID, { resource_id: RESOURCE_ID, response_wrapped: false })
  })

  it('creates resource fields in chunks of at most 100', async () => {
    const body = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`key${i}`, 'v']))
    const col = makeCollection({ item: [{ name: 'Get Items', request: { method: 'GET', url: { raw: '/items' } }, response: [{ name: 'Success', code: 200, body: JSON.stringify(body) }] }] })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {}, { createResources: true })
    const calls = vi.mocked(createBatchFieldsForResource).mock.calls
    expect(calls.map((c) => c[1].length)).toEqual([100, 1])
    expect(calls[0][0]).toBe(RESOURCE_ID)
  })

  it('creates project variables from collection variables', async () => {
    const col = makeCollection({ variable: [{ key: 'base', value: 'http://localhost' }] })
    const plan = buildImportPlan(col, null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createProjectVariable).toHaveBeenCalledWith(PROJ_ID, { key: 'base', value: 'http://localhost' })
  })

  it('creates environment and env variables when environment file is given', async () => {
    const env = makeEnvFile('Prod', [{ key: 'host', value: 'https://example.com' }])
    const plan = buildImportPlan(makeCollection(), [env])
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createEnvironment).toHaveBeenCalledWith(PROJ_ID, { name: 'Prod' })
    expect(createEnvironmentVariable).toHaveBeenCalledWith(ENV_ID, { key: 'host', value: 'https://example.com' })
  })

  it('imports an environment file named "local" as "local (imported)", since "local" is reserved (ADR 037 §3)', async () => {
    const env = makeEnvFile('local', [{ key: 'host', value: 'http://localhost:8000' }])
    const steps: string[] = []
    await executeImport(buildImportPlan(makeCollection(), [env]), { mode: 'new', name: 'Test' }, (label) => steps.push(label))
    expect(createEnvironment).toHaveBeenCalledWith(PROJ_ID, { name: 'local (imported)' })
    expect(createEnvironment).not.toHaveBeenCalledWith(PROJ_ID, { name: 'local' })
    expect(createEnvironmentVariable).toHaveBeenCalledWith(ENV_ID, { key: 'host', value: 'http://localhost:8000' })
    expect(steps).toContain('Created environment "local (imported)" ("local" is reserved for your private local environment)')
  })

  it('creates no environment when no environment file is given', async () => {
    const plan = buildImportPlan(makeCollection(), null)
    await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})
    expect(createEnvironment).not.toHaveBeenCalled()
  })

  it("keeps only the environment files' environments in a project it creates, reusing a default of the same name", async () => {
    const defaultEnvironment = (id: string, name: string) => ({
      id, project_id: PROJ_ID, name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '',
    })
    vi.mocked(listEnvironments).mockResolvedValue([defaultEnvironment('env-development', 'development'), defaultEnvironment('env-production', 'production')])
    const plan = buildImportPlan(makeCollection(), [
      makeEnvFile('production', [{ key: 'host', value: 'p' }]),
      makeEnvFile('Staging', [{ key: 'host', value: 's' }]),
    ])

    const result = await executeImport(plan, { mode: 'new', name: 'Test' }, () => {})

    expect(deleteEnvironment).toHaveBeenCalledTimes(1)
    expect(deleteEnvironment).toHaveBeenCalledWith('env-development')
    expect(createEnvironment).toHaveBeenCalledTimes(1)
    expect(createEnvironment).toHaveBeenCalledWith(PROJ_ID, { name: 'Staging' })
    expect(result.environments).toEqual([
      { id: 'env-production', name: 'production', created: true },
      { id: ENV_ID, name: 'Staging', created: true },
    ])
    expect(result.selectedEnvironmentId).toBe('env-production')
  })

  it('creates a new project with a Base URL that follows the environment files\' host', async () => {
    const plan = buildImportPlan(
      makeCollection({ variable: [{ key: 'baseUrl', value: 'https://staging.example.com' }], item: [{ name: 'Users', request: { method: 'GET', url: { raw: '{{baseUrl}}/users' } } }] }),
      [makeEnvFile('Production', [{ key: 'baseUrl', value: 'https://api.example.com' }])],
    )

    const result = await executeImport(plan, { mode: 'new', name: 'Shop' }, () => {})

    expect(createProject).toHaveBeenCalledWith({ name: 'Shop', base_url: '{{apiHost}}' })
    expect(result.baseUrlFollows).toBe('{{apiHost}}')
    expect(listProjects).not.toHaveBeenCalled()
  })

  it('keeps the default environments of an existing project', async () => {
    vi.mocked(listEnvironments).mockResolvedValue([{
      id: 'env-development', project_id: PROJ_ID, name: 'development', is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '',
    }])

    await executeImport(buildImportPlan(makeCollection(), [makeEnvFile('Staging', [])]), { mode: 'existing', projectId: PROJ_ID }, () => {})

    expect(deleteEnvironment).not.toHaveBeenCalled()
    expect(createEnvironment).toHaveBeenCalledWith(PROJ_ID, { name: 'Staging' })
  })

  it('still finishes when the selection cannot be saved', async () => {
    vi.mocked(activateEnvironment).mockRejectedValueOnce(new Error('Network error'))

    const result = await executeImport(buildImportPlan(makeCollection(), [makeEnvFile('Prod', [])]), { mode: 'new', name: 'Test' }, () => {})

    expect(result.selectedEnvironmentId).toBe(ENV_ID)
  })

  it('emits progress steps via onStep callback', async () => {
    const col = makeCollection({
      item: [{ name: 'Get', request: { method: 'GET', url: { raw: '/x' } } }],
    })
    const plan = buildImportPlan(col, null)
    const steps: string[] = []
    await executeImport(plan, { mode: 'new', name: 'Test' }, (label) => { steps.push(label) })
    expect(steps).toContain('Created project')
    expect(steps.some((s) => s.includes('endpoint'))).toBe(true)
  })

  it('returns correct result counts', async () => {
    const col = makeCollection({
      item: [{
        name: 'Create', request: {
          method: 'POST', url: { raw: '/items' },
          body: { mode: 'raw', raw: JSON.stringify({ name: 'x' }) },
        },
        response: [{ name: 'Created', code: 201, body: JSON.stringify({ id: 1 }) }],
      }],
      variable: [{ key: 'base', value: 'x' }],
    })
    const env = makeEnvFile('Prod', [{ key: 'host', value: 'y' }])
    const plan = buildImportPlan(col, [env])
    const result = await executeImport(plan, { mode: 'new', name: 'Test' }, () => {}, { createResources: true })
    expect(result.projectId).toBe(PROJ_ID)
    expect(result.endpointCount).toBe(1)
    expect(result.dtoCount).toBe(1)
    expect(result.resourceCount).toBe(1)
    expect(result.exampleCount).toBe(1)
    expect(result.variableCount).toBe(2)
  })

  it('propagates API errors to the caller', async () => {
    vi.mocked(createProject).mockRejectedValue(new Error('Network error'))
    const plan = buildImportPlan(makeCollection(), null)
    await expect(executeImport(plan, { mode: 'new', name: 'Test' }, () => {})).rejects.toThrow('Network error')
  })
})

// ── Placeholder variables ─────────────────────────────────────────────────────

describe('planPlaceholderNames', () => {
  it('finds every {{name}} an endpoint carries: path, query, header and path-param values, body and auth', () => {
    const plan = buildImportPlan(makeCollection({
      item: [
        {
          name: 'Everything',
          request: {
            method: 'POST',
            url: {
              raw: '/{{tenant}}/orders/:id?page={{page}}',
              query: [{ key: 'page', value: '{{page}}' }, { key: '{{queryKey}}', value: 'x', disabled: true }],
              variable: [{ key: 'id', value: '{{orderId}}' }],
            },
            header: [{ key: 'X-Trace', value: '{{ traceId }}' }, { key: '{{headerKey}}', value: 'v', disabled: true }],
            body: { mode: 'raw', raw: '{"note":"{{note}}"}' },
            auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] },
          },
        },
        {
          name: 'Form',
          request: {
            method: 'POST',
            url: { raw: '/form' },
            body: { mode: 'urlencoded', urlencoded: [{ key: 'code', value: '{{code}}' }] },
            auth: { type: 'basic', basic: [{ key: 'username', value: '{{user}}' }, { key: 'password', value: '{{pass}}' }] },
          },
        },
        {
          name: 'OAuth',
          request: {
            method: 'GET',
            url: { raw: '/me' },
            auth: { type: 'oauth2', oauth2: [
              { key: 'grant_type', value: 'client_credentials' },
              { key: 'accessTokenUrl', value: '{{authHost}}/token' },
              { key: 'clientId', value: '{{clientId}}' },
            ] },
          },
        },
      ],
    }), null)

    expect(planPlaceholderNames(plan, false)).toEqual([
      'tenant', 'note', 'page', 'traceId', 'orderId', 'token', 'code', 'user', 'pass', 'authHost', 'clientId',
    ])
  })

  it("adds a new project's Base URL and Default Auth, which only a new project gets", () => {
    const plan = buildImportPlan(makeCollection({
      variable: [{ key: 'baseUrl', value: 'https://{{host}}/api' }],
      auth: { type: 'apikey', apikey: [{ key: 'value', value: '{{apiKey}}' }, { key: 'key', value: 'X-Key' }] },
      item: [],
    }), null)

    expect(planPlaceholderNames(plan, true)).toEqual(['host', 'apiKey'])
    expect(planPlaceholderNames(plan, false)).toEqual([])
  })

  it('leaves out the four built-in dynamic variables, so an import never seeds them as empty variables', () => {
    const plan = buildImportPlan(makeCollection({
      item: [{
        name: 'Dynamic',
        request: {
          method: 'POST',
          url: { raw: '/users/{{$guid}}?at={{$timestamp}}', query: [{ key: 'at', value: '{{$timestamp}}' }] },
          header: [{ key: 'X-Id', value: '{{$randomInt}}' }],
          body: { mode: 'raw', raw: '{"email":"{{$randomEmail}}","tenant":"{{tenant}}"}' },
        },
      }],
    }), null)

    expect(planPlaceholderNames(plan, false)).toEqual(['tenant'])
  })

  it('leaves out baseUrl, blank and over-long names, and counts names differing only in case once', () => {
    const long = 'a'.repeat(256)
    const plan = buildImportPlan(makeCollection({
      item: [{
        name: 'E',
        request: { method: 'GET', url: { raw: `/{{baseUrl}}/{{ }}/{{${long}}}/{{Token}}/{{token}}/{{Token}}` } },
      }],
    }), null)

    expect(planPlaceholderNames(plan, false)).toEqual(['Token'])
  })
})

describe('executeImport — placeholder variables', () => {
  const collection = makeCollection({
    variable: [{ key: 'region', value: 'eu' }],
    item: [{
      name: 'Get Order',
      request: {
        method: 'GET',
        url: { raw: '/{{region}}/{{tenant}}/orders?status={{status}}', query: [{ key: 'status', value: '{{status}}' }] },
        header: [{ key: 'Authorization', value: 'Bearer {{token}}' }, { key: 'X-Locale', value: '{{locale}}' }],
        body: { mode: 'raw', raw: '{"user":"{{userId}}"}' },
      },
    }],
  })
  const PROJECT = 'existing-proj'

  type EnvRow = ReturnType<typeof envVariable>
  function environment(id: string, name: string) {
    return { id, project_id: PROJECT, name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
  }
  function envVariable(environmentId: string, key: string, value: string | null = 'set'): EnvironmentVariable {
    return { id: `ev-${environmentId}-${key}`, environment_id: environmentId, key, value, created_at: '', updated_at: '' }
  }
  function projectVariable(key: string, value: string | null = 'set') {
    return { id: `pv-${key}`, project_id: PROJECT, key, value, created_at: '', updated_at: '' }
  }

  // A small in-memory server: environment keys are unique per environment case-insensitively,
  // a key created in one environment is copied with no value into every sibling lacking it
  // (EnvironmentVariableService::propagateKeyToSiblings), and a new environment starts with its
  // siblings' keys (EnvironmentService::seedVariableKeysFromSiblings).
  let environments: ReturnType<typeof environment>[]
  let store: Map<string, EnvRow[]>
  let projectVariables: ReturnType<typeof projectVariable>[]
  function givenEnvironments(spec: Record<string, Array<[string, string | null]>>) {
    environments = Object.keys(spec).map((id) => environment(id, id))
    store = new Map(Object.entries(spec).map(([id, rows]) => [id, rows.map(([key, value]) => envVariable(id, key, value))]))
  }
  function valuesIn(envId: string) {
    return Object.fromEntries((store.get(envId) ?? []).map((row) => [row.key, row.value]))
  }
  async function fakeCreateEnvironmentVariable(envId: string, payload: { key: string; value: string | null }) {
    const lower = payload.key.toLowerCase()
    if (store.get(envId)!.some((row) => row.key.toLowerCase() === lower)) throw new Error('The key has already been taken.')
    const created = envVariable(envId, payload.key, payload.value)
    for (const [id, rows] of store) {
      if (id === envId) rows.push(created)
      else if (!rows.some((row) => row.key.toLowerCase() === lower)) rows.push(envVariable(id, payload.key, null))
    }
    return created
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(createEndpoint).mockResolvedValue({
      id: EP_ID, project_id: PROJECT, folder_id: null, resource_id: null, response_shape: 'single' as const, response_wrapped: false, request_schema_id: null,
      order: 0, method: 'GET', path: '/x', name: 'Get Order', description: null,
      auth_type: 'none', auth_config: null, query_params: null, headers: null, body: null, body_mode: null, path_params: null, is_local: false, source: null, created_at: '', updated_at: '',
    })
    vi.mocked(createDTO).mockResolvedValue({
      id: DTO_ID, endpoint_id: EP_ID, description: null, used_by_count: 1, used_by: null, created_at: '', updated_at: '',
    })
    givenEnvironments({ 'env-dev': [], 'env-prod': [] })
    projectVariables = []
    vi.mocked(listEnvironments).mockImplementation(async () => [...environments])
    vi.mocked(listEnvironmentVariables).mockImplementation(async (envId) => [...(store.get(envId) ?? [])])
    vi.mocked(createEnvironmentVariable).mockImplementation(fakeCreateEnvironmentVariable)
    vi.mocked(updateEnvironmentVariable).mockImplementation(async (id, payload) => {
      const row = [...store.values()].flat().find((r) => r.id === id)!
      if ('value' in payload) row.value = payload.value ?? null
      if ('is_secret' in payload) row.is_secret = payload.is_secret
      return row
    })
    let createdEnvironments = 0
    vi.mocked(createEnvironment).mockImplementation(async (_projectId, payload) => {
      const keys = new Map([...store.values()].flat().map((row) => [row.key.toLowerCase(), row.key]))
      // The first one gets ENV_ID, so a single created environment is easy to name.
      const id = ++createdEnvironments === 1 ? ENV_ID : `${ENV_ID}-${createdEnvironments}`
      environments.push(environment(id, payload.name))
      store.set(id, [...keys.values()].map((key) => envVariable(id, key, null)))
      return environment(id, payload.name)
    })
    vi.mocked(listProjectVariables).mockImplementation(async () => [...projectVariables])
    vi.mocked(createProjectVariable).mockImplementation(async (_projectId, payload) => {
      const created = projectVariable(payload.key, payload.value)
      projectVariables.push(created)
      return created
    })
    vi.mocked(listGlobalVariables).mockResolvedValue([])
  })

  function seeded() {
    return vi.mocked(createEnvironmentVariable).mock.calls.map(([envId, payload]) => [envId, payload.key, payload.value])
  }

  it('adds each undeclared {{name}} to the environments with no value, and counts it', async () => {
    const steps: Array<[string, number, number]> = []
    const result = await executeImport(
      buildImportPlan(collection, null),
      { mode: 'existing', projectId: PROJECT },
      (label, done, total) => steps.push([label, done, total]),
    )

    // One create per name — the server copies a new key into every sibling environment. The
    // collection variable `region` goes first, with its value, so no placeholder repeats it.
    expect(seeded()).toEqual([
      ['env-dev', 'region', 'eu'],
      ['env-dev', 'tenant', null],
      ['env-dev', 'userId', null],
      ['env-dev', 'status', null],
      ['env-dev', 'token', null],
      ['env-dev', 'locale', null],
    ])
    expect(createProjectVariable).not.toHaveBeenCalled()
    expect(result.placeholderVariableCount).toBe(5)
    expect(result.placeholderVariableTarget).toBe('environments')
    expect(result.variableCount).toBe(1)
    const last = steps[steps.length - 1]
    expect(last[0]).toBe("Added 5 empty variables for the requests' {{placeholders}}")
    expect(last[1]).toBe(last[2])
  })

  it('adds variables through a shared environment, never only to the viewer\'s private local one (ADR 037 §3)', async () => {
    // `local` sorts first, but a key created there wouldn't reach the shared environments.
    givenEnvironments({ 'env-local': [], 'env-dev': [], 'env-prod': [] })
    environments[0] = { ...environments[0], name: 'local', is_local: true }
    await executeImport(buildImportPlan(collection, null), { mode: 'existing', projectId: PROJECT }, () => {})

    expect(seeded().map(([envId]) => envId)).toEqual(['env-dev', 'env-dev', 'env-dev', 'env-dev', 'env-dev', 'env-dev'])
  })

  it('leaves out names a project variable (any case), every environment or a Global variable already has', async () => {
    projectVariables = [projectVariable('region', 'eu'), projectVariable('Tenant', '')]
    givenEnvironments({ 'env-dev': [['status', null]], 'env-prod': [['status', null], ['Locale', 'set']] })
    vi.mocked(listGlobalVariables).mockResolvedValue([
      { id: 'g-token', key: 'token', value: 'mine', created_at: '', updated_at: '' },
    ])

    const result = await executeImport(buildImportPlan(collection, null), { mode: 'existing', projectId: PROJECT }, () => {})

    // Once per environment in each of the two variable steps.
    expect(listEnvironmentVariables).toHaveBeenCalledTimes(4)
    // `region` is a project variable, so the collection's value doesn't shadow it. `locale` is
    // missing only from development, so it goes there in production's spelling.
    expect(seeded()).toEqual([
      ['env-dev', 'userId', null],
      ['env-dev', 'Locale', null],
    ])
    expect(result.placeholderVariableCount).toBe(2)
    expect(result.variableCount).toBe(0)
    expect(updateEndpoint).not.toHaveBeenCalled()
  })

  it('leaves out names the imported environment file defines', async () => {
    givenEnvironments({})
    const plan = buildImportPlan(makeCollection({ item: collection.item }), [makeEnvFile('Postman', [
      { key: 'tenant', value: 'acme' },
      { key: 'token', value: 'secret' },
    ])])

    const result = await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

    expect(seeded().filter(([, , value]) => value === null)).toEqual([
      [ENV_ID, 'region', null],
      [ENV_ID, 'userId', null],
      [ENV_ID, 'status', null],
      [ENV_ID, 'locale', null],
    ])
    expect(result.placeholderVariableCount).toBe(4)
  })

  it('falls back to empty project variables when the project has no environment', async () => {
    givenEnvironments({})

    const result = await executeImport(buildImportPlan(collection, null), { mode: 'existing', projectId: PROJECT }, () => {})

    expect(createEnvironmentVariable).not.toHaveBeenCalled()
    expect(vi.mocked(createProjectVariable).mock.calls.map(([, payload]) => [payload.key, payload.value])).toEqual([
      ['region', 'eu'],
      ['tenant', null],
      ['userId', null],
      ['status', null],
      ['token', null],
      ['locale', null],
    ])
    expect(result.placeholderVariableCount).toBe(5)
    expect(result.placeholderVariableTarget).toBe('project')
    expect(result.collectionVariableTarget).toBe('project')
  })

  it('skips a name the server refuses and still finishes the import', async () => {
    vi.mocked(createEnvironmentVariable).mockImplementation(async (envId, payload) => {
      if (payload.key === 'status') throw new Error('The key has already been taken.')
      return fakeCreateEnvironmentVariable(envId, payload)
    })
    const steps: Array<[string, number, number]> = []

    const result = await executeImport(
      buildImportPlan(collection, null),
      { mode: 'existing', projectId: PROJECT },
      (label, done, total) => steps.push([label, done, total]),
    )

    expect(seeded().map(([, key]) => key)).toEqual(['region', 'tenant', 'userId', 'status', 'token', 'locale'])
    expect(result.placeholderVariableCount).toBe(4)
    expect(result.placeholderFailedNames).toEqual(['status'])
    expect(result.placeholderUncheckedNames).toEqual([])
    expect(result.endpointCount).toBe(1)
    const last = steps[steps.length - 1]
    expect(last[0]).toBe("Added 4 empty variables for the requests' {{placeholders}} — 1 couldn't be added")
    expect(last[1]).toBe(last[2])
  })

  it('skips the step, without failing the import, when the project cannot be read back', async () => {
    vi.mocked(listGlobalVariables).mockRejectedValue(new Error('Network error'))
    const steps: string[] = []

    const result = await executeImport(buildImportPlan(collection, null), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

    // Only the collection variable, which doesn't depend on the Global variables.
    expect(seeded()).toEqual([['env-dev', 'region', 'eu']])
    expect(result.placeholderVariableCount).toBe(0)
    expect(result.placeholderVariableTarget).toBeNull()
    // Unchecked, so every name is listed to check — including `region`, which the collection variable covers.
    expect(result.placeholderUncheckedNames).toEqual(['region', 'tenant', 'userId', 'status', 'token', 'locale'])
    expect(result.placeholderFailedNames).toEqual([])
    expect(steps[steps.length - 1]).toBe("Couldn't check which {{placeholder}} variables already exist — none were added")
  })

  it('creates nothing on a re-import once every environment has every name', async () => {
    const all: Array<[string, string | null]> = ['region', 'tenant', 'status', 'token', 'locale', 'userId'].map((key) => [key, null])
    givenEnvironments({ 'env-dev': all, 'env-prod': all })
    const steps: string[] = []
    const result = await executeImport(
      buildImportPlan(collection, null),
      { mode: 'existing', projectId: PROJECT },
      (label) => steps.push(label),
    )

    expect(createEnvironmentVariable).not.toHaveBeenCalled()
    expect(result.placeholderVariableCount).toBe(0)
    expect(result.variableCount).toBe(0)
    expect(steps).toContain('The project already has every collection variable')
    expect(steps[steps.length - 1]).toBe('Every {{placeholder}} the requests use already has a variable')
  })

  it('reads nothing back when the requests use no {{placeholder}}', async () => {
    const plan = buildImportPlan(makeCollection({
      item: [{ name: 'Plain', request: { method: 'GET', url: { raw: '/health' } } }],
    }), null)

    await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

    expect(listGlobalVariables).not.toHaveBeenCalled()
    expect(createEnvironmentVariable).not.toHaveBeenCalled()
    expect(createProjectVariable).not.toHaveBeenCalled()
  })

  describe('collection variables', () => {
    const withVariables = (variable: Array<{ key: string; value?: string }>) =>
      makeCollection({ variable, item: [{ name: 'Plain', request: { method: 'GET', url: { raw: '/health' } } }] })

    it('adds them to every environment with their values, where the Variables panel lists them', async () => {
      const steps: string[] = []
      const result = await executeImport(
        buildImportPlan(withVariables([{ key: 'tenant', value: 'acme' }, { key: 'token', value: '' }, { key: 'userId' }]), null),
        { mode: 'existing', projectId: PROJECT },
        (label) => steps.push(label),
      )

      expect(createProjectVariable).not.toHaveBeenCalled()
      expect(valuesIn('env-dev')).toEqual({ tenant: 'acme', token: '', userId: null })
      // The server's copy into production starts empty; the import fills in the value.
      expect(valuesIn('env-prod')).toEqual({ tenant: 'acme', token: null, userId: null })
      expect(updateEnvironmentVariable).toHaveBeenCalledTimes(1)
      expect(result.variableCount).toBe(3)
      expect(result.collectionVariableTarget).toBe('environments')
      expect(result.collectionVariableFailedNames).toEqual([])
      expect(steps).toContain('Added 3 collection variables to every environment')
    })

    it('skips an empty one that is one of the user\'s Global variables, as a placeholder would be', async () => {
      vi.mocked(listGlobalVariables).mockResolvedValue([
        { id: 'g-token', key: 'token', value: 'mine', created_at: '', updated_at: '' },
        { id: 'g-tenant', key: 'tenant', value: 'mine', created_at: '', updated_at: '' },
      ])

      const result = await executeImport(
        buildImportPlan(withVariables([{ key: 'token', value: '' }, { key: 'tenant', value: 'acme' }]), null),
        { mode: 'existing', projectId: PROJECT },
        () => {},
      )

      // `tenant` carries a value of its own, so it is added even though a Global shares its name.
      expect(seeded()).toEqual([['env-dev', 'tenant', 'acme']])
      expect(result.variableCount).toBe(1)
    })

    it('puts them in the environment an environment file creates when the project has none', async () => {
      givenEnvironments({})
      const plan = buildImportPlan(
        withVariables([{ key: 'tenant', value: 'acme' }, { key: 'region', value: 'eu' }]),
        [makeEnvFile('Postman', [{ key: 'region', value: 'us' }])],
      )

      const result = await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(createProjectVariable).not.toHaveBeenCalled()
      // The file's own value wins; the collection fills in what the file doesn't set.
      expect(valuesIn(ENV_ID)).toEqual({ region: 'us', tenant: 'acme' })
      expect(result.collectionVariableTarget).toBe('environments')
      // Two collection variables created; the file's `region` only replaces the collection's
      // value, which adds nothing.
      expect(result.variableCount).toBe(2)
    })

    it('skips the reserved baseUrl key, which is the Base URL', async () => {
      const plan = buildImportPlan(withVariables([{ key: 'tenant', value: 'acme' }]), null)
      plan.collectionVariables.push({ key: 'baseUrl', value: '{{host}}' })

      const result = await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(seeded()).toEqual([['env-dev', 'tenant', 'acme']])
      expect(result.variableCount).toBe(1)
    })

    it('overwrites nothing: a name some environment has goes only where it is missing, in that spelling', async () => {
      givenEnvironments({ 'env-dev': [['Tenant', 'dev-tenant']], 'env-prod': [] })

      const result = await executeImport(
        buildImportPlan(withVariables([{ key: 'tenant', value: 'acme' }, { key: 'TENANT', value: 'again' }]), null),
        { mode: 'existing', projectId: PROJECT },
        () => {},
      )

      expect(seeded()).toEqual([['env-prod', 'Tenant', 'acme']])
      expect(valuesIn('env-dev')).toEqual({ Tenant: 'dev-tenant' })
      expect(valuesIn('env-prod')).toEqual({ Tenant: 'acme' })
      expect(updateEnvironmentVariable).not.toHaveBeenCalled()
      expect(result.variableCount).toBe(1)
    })

    it('names a variable the server refuses, or whose value could not be set everywhere, and still finishes', async () => {
      vi.mocked(createEnvironmentVariable).mockImplementation(async (envId, payload) => {
        if (payload.key === 'token') throw new Error('The key has already been taken.')
        return fakeCreateEnvironmentVariable(envId, payload)
      })
      vi.mocked(updateEnvironmentVariable).mockRejectedValue(new Error('Network error'))
      const steps: string[] = []

      const result = await executeImport(
        buildImportPlan(withVariables([{ key: 'token', value: 't' }, { key: 'tenant', value: 'acme' }]), null),
        { mode: 'existing', projectId: PROJECT },
        (label) => steps.push(label),
      )

      expect(result.collectionVariableFailedNames).toEqual(['token', 'tenant'])
      expect(result.variableCount).toBe(1)
      expect(result.endpointCount).toBe(1)
      expect(steps).toContain("Added 1 collection variable to every environment — 2 couldn't be saved everywhere")
    })

    it('names every one, without failing the import, when the project cannot be read back', async () => {
      vi.mocked(listEnvironments).mockRejectedValue(new Error('Network error'))
      const steps: string[] = []

      const result = await executeImport(
        buildImportPlan(withVariables([{ key: 'token', value: 't' }, { key: 'tenant', value: 'acme' }]), null),
        { mode: 'existing', projectId: PROJECT },
        (label) => steps.push(label),
      )

      expect(createEnvironmentVariable).not.toHaveBeenCalled()
      expect(createProjectVariable).not.toHaveBeenCalled()
      expect(result.collectionVariableFailedNames).toEqual(['token', 'tenant'])
      expect(result.endpointCount).toBe(1)
      expect(steps).toContain("2 collection variables couldn't be added")
    })

    it('starts an imported environment with the collection values, the file\'s own values winning', async () => {
      const plan = buildImportPlan(
        withVariables([{ key: 'tenant', value: 'acme' }, { key: 'region', value: 'eu' }]),
        [makeEnvFile('Postman', [{ key: 'region', value: 'us' }, { key: 'host', value: 'h' }])],
      )

      const result = await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(valuesIn(ENV_ID)).toEqual({ tenant: 'acme', region: 'us', host: 'h' })
      expect(valuesIn('env-dev')).toEqual({ tenant: 'acme', region: 'eu', host: null })
      expect(valuesIn('env-prod')).toEqual({ tenant: 'acme', region: 'eu', host: null })
      // `region` was already in the new environment, so it was filled in, not created twice.
      expect(seeded().filter(([envId]) => envId === ENV_ID)).toEqual([[ENV_ID, 'host', 'h']])
      // Tenant and region are created by the collection step, host by the file; the fill adds none.
      expect(result.variableCount).toBe(3)
    })
  })

  describe('environment and globals files (ADR 032, Postman environments)', () => {
    const noEndpoints = () => makeCollection()

    it('imports every environment file, each with its own values, and selects the first', async () => {
      givenEnvironments({})
      const plan = buildImportPlan(noEndpoints(), [
        makeEnvFile('Staging', [{ key: 'host', value: 'https://staging.example.com' }, { key: 'pageSize', value: '20' }]),
        makeEnvFile('Production', [{ key: 'host', value: 'https://api.example.com' }]),
      ])

      const result = await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(createEnvironment).toHaveBeenCalledTimes(2)
      expect(valuesIn(ENV_ID)).toEqual({ host: 'https://staging.example.com', pageSize: '20' })
      // A key only Staging sets is mirrored into Production with no value (ADR 032).
      expect(valuesIn(`${ENV_ID}-2`)).toEqual({ host: 'https://api.example.com', pageSize: null })
      expect(result.environments).toEqual([
        { id: ENV_ID, name: 'Staging', created: true },
        { id: `${ENV_ID}-2`, name: 'Production', created: true },
      ])
      expect(result.selectedEnvironmentId).toBe(ENV_ID)
      expect(activateEnvironment).toHaveBeenCalledWith(ENV_ID)
    })

    it('fills an environment of the same name instead of creating a second, never overwriting a value', async () => {
      givenEnvironments({ 'env-dev': [], Staging: [['host', null], ['token', 'kept']] })
      const steps: string[] = []
      const plan = buildImportPlan(noEndpoints(), [makeEnvFile('Staging', [
        { key: 'host', value: 'https://staging.example.com' },
        { key: 'token', value: 'from-file' },
        { key: 'extra', value: 'x' },
      ])])

      const result = await executeImport(plan, { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

      expect(createEnvironment).not.toHaveBeenCalled()
      expect(valuesIn('Staging')).toEqual({ host: 'https://staging.example.com', token: 'kept', extra: 'x' })
      expect(result.environments).toEqual([{ id: 'Staging', name: 'Staging', created: false }])
      expect(result.selectedEnvironmentId).toBe('Staging')
      expect(steps).toContain('Filled 2 variables in environment "Staging"')
      // Only extra is new; host was filled and token kept
      expect(result.variableCount).toBe(1)
    })

    it('matches by exact name only, and never the viewer\'s private local environment', async () => {
      givenEnvironments({ staging: [], 'env-local': [] })
      environments[1] = { ...environments[1], name: 'Staging', is_local: true }

      await executeImport(buildImportPlan(noEndpoints(), [makeEnvFile('Staging', [])]), { mode: 'existing', projectId: PROJECT }, () => {})

      expect(createEnvironment).toHaveBeenCalledWith(PROJECT, { name: 'Staging' })
    })

    it('changes nothing when the same environment file is imported again', async () => {
      givenEnvironments({ 'env-dev': [] })
      const plan = () => buildImportPlan(noEndpoints(), [makeEnvFile('Staging', [{ key: 'host', value: 'h' }])])
      await executeImport(plan(), { mode: 'existing', projectId: PROJECT }, () => {})
      vi.mocked(createEnvironment).mockClear()
      vi.mocked(createEnvironmentVariable).mockClear()
      vi.mocked(updateEnvironmentVariable).mockClear()
      const steps: string[] = []

      const result = await executeImport(plan(), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

      expect(createEnvironment).not.toHaveBeenCalled()
      expect(createEnvironmentVariable).not.toHaveBeenCalled()
      expect(updateEnvironmentVariable).not.toHaveBeenCalled()
      expect(result.variableCount).toBe(0)
      expect(steps).toContain('Environment "Staging" already had every value')
    })

    it('lets the file\'s value replace a collection value this import just added to a matched environment', async () => {
      givenEnvironments({ Staging: [] })
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'region', value: 'eu' }] }),
        [makeEnvFile('Staging', [{ key: 'region', value: 'us' }])],
      )

      await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(valuesIn('Staging')).toEqual({ region: 'us' })
    })

    it('gives a created environment the collection\'s value for a key it was seeded with empty', async () => {
      // `region` already exists (a past import), so the collection step adds nothing; the new
      // environment is seeded with it empty and takes the collection's value.
      givenEnvironments({ 'env-dev': [['region', 'dev-region']] })
      const plan = buildImportPlan(
        makeCollection({ variable: [{ key: 'region', value: 'eu' }] }),
        [makeEnvFile('Staging', [{ key: 'host', value: 'h' }])],
      )

      await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(valuesIn(ENV_ID)).toEqual({ region: 'eu', host: 'h' })
      expect(valuesIn('env-dev')).toEqual({ region: 'dev-region', host: null })
    })

    it('imports environment files without a collection', async () => {
      givenEnvironments({ 'env-dev': [] })

      const result = await executeImport(
        buildImportPlan(null, [makeEnvFile('Staging', [{ key: 'host', value: 'h' }])]),
        { mode: 'existing', projectId: PROJECT },
        () => {},
      )

      expect(createEndpoint).not.toHaveBeenCalled()
      expect(valuesIn(ENV_ID)).toEqual({ host: 'h' })
      expect(result.projectId).toBe(PROJECT)
    })

    it("puts an environment file's reserved baseUrl in its apiHost", async () => {
      givenEnvironments({})

      await executeImport(
        buildImportPlan(null, [makeEnvFile('Staging', [{ key: 'baseUrl', value: 'https://x' }, { key: 'host', value: 'h' }])]),
        { mode: 'existing', projectId: PROJECT },
        () => {},
      )

      expect(valuesIn(ENV_ID)).toEqual({ apiHost: 'https://x', host: 'h' })
    })

    describe("an existing project's Base URL", () => {
      const project = (baseUrl: string | null) => ({ id: PROJECT, base_url: baseUrl }) as Awaited<ReturnType<typeof listProjects>>[number]
      const hostPlan = () => buildImportPlan(null, [makeEnvFile('Staging', [{ key: 'baseUrl', value: 'https://staging.example.com' }])])

      it('becomes {{apiHost}} while it is empty', async () => {
        givenEnvironments({})
        vi.mocked(listProjects).mockResolvedValueOnce([project(null)])
        const steps: string[] = []

        const result = await executeImport(hostPlan(), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

        expect(updateProject).toHaveBeenCalledWith(PROJECT, { base_url: '{{apiHost}}' })
        expect(result.baseUrlFollows).toBe('{{apiHost}}')
        expect(result.baseUrlKept).toBeNull()
        expect(steps).toContain("The Base URL follows each environment's {{apiHost}}")
      })

      it('is left alone when it is set, and reported', async () => {
        givenEnvironments({})
        vi.mocked(listProjects).mockResolvedValueOnce([project('https://staging.example.com')])

        const result = await executeImport(hostPlan(), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(updateProject).not.toHaveBeenCalled()
        expect(result.baseUrlKept).toBe('https://staging.example.com')
        expect(result.baseUrlFollows).toBeNull()
      })

      it('needs no change when it already uses the variable', async () => {
        givenEnvironments({})
        vi.mocked(listProjects).mockResolvedValueOnce([project('{{apiHost}}/v2')])

        const result = await executeImport(hostPlan(), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(updateProject).not.toHaveBeenCalled()
        // The done screen shows the Base URL the project really has.
        expect(result.baseUrlFollows).toBe('{{apiHost}}/v2')
      })

      it('is never written when the project is missing from the list', async () => {
        givenEnvironments({})
        vi.mocked(listProjects).mockResolvedValueOnce([])

        const result = await executeImport(hostPlan(), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(updateProject).not.toHaveBeenCalled()
        expect(result.baseUrlKept).toBe('')
      })

      it('says so when the write is refused, and still finishes', async () => {
        givenEnvironments({})
        vi.mocked(listProjects).mockResolvedValueOnce([project(null)])
        vi.mocked(updateProject).mockRejectedValueOnce(new Error('This action is unauthorized.'))
        const steps: string[] = []

        const result = await executeImport(hostPlan(), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

        expect(result.baseUrlKept).toBe('')
        expect(result.baseUrlFollows).toBeNull()
        expect(result.selectedEnvironmentId).toBe(ENV_ID)
        expect(steps).toContain("Couldn't set the project's Base URL")
      })

      it('is never overwritten when the project cannot be read', async () => {
        givenEnvironments({})
        vi.mocked(listProjects).mockRejectedValueOnce(new Error('Network error'))

        const result = await executeImport(hostPlan(), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(updateProject).not.toHaveBeenCalled()
        expect(result.baseUrlKept).toBe('')
        expect(result.selectedEnvironmentId).toBe(ENV_ID)
      })
    })

    it("gives each environment its own host, the collection's for one whose file sets none", async () => {
      givenEnvironments({})
      vi.mocked(listProjects).mockResolvedValueOnce([{ id: PROJECT, base_url: null } as Awaited<ReturnType<typeof listProjects>>[number]])
      const plan = buildImportPlan(
        makeCollection({
          variable: [{ key: 'baseUrl', value: 'https://staging.example.com' }],
          item: [{ name: 'Users', request: { method: 'GET', url: { raw: '{{baseUrl}}/users' } } }],
        }),
        [
          makeEnvFile('Production', [{ key: 'baseUrl', value: 'https://api.example.com' }]),
          makeEnvFile('QA', [{ key: 'token', value: 't' }]),
        ],
      )

      await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

      expect(valuesIn(ENV_ID)).toEqual({ apiHost: 'https://api.example.com', token: null })
      expect(valuesIn(`${ENV_ID}-2`)).toEqual({ apiHost: 'https://staging.example.com', token: 't' })
      expect(updateProject).toHaveBeenCalledWith(PROJECT, { base_url: '{{apiHost}}' })
    })

    describe('secret values', () => {
      let overrides: VariableOverride[]
      const override = (environmentId: string | null, key: string, value: string | null): VariableOverride => ({
        id: `vo-${environmentId}-${key}`, project_id: PROJECT, environment_id: environmentId, key, value, created_at: '', updated_at: '',
      })
      beforeEach(() => {
        overrides = []
        vi.mocked(listVariableOverrides).mockImplementation(async () => [...overrides])
        vi.mocked(createVariableOverride).mockImplementation(async (_projectId, payload) => {
          const row = override(payload.environment_id ?? null, payload.key, payload.value)
          overrides.push(row)
          return row
        })
        vi.mocked(updateVariableOverride).mockImplementation(async (id, payload) => {
          const row = overrides.find((o) => o.id === id)!
          row.value = payload.value ?? null
          return row
        })
      })
      const secretFile = (name: string) => makeEnvFile(name, [
        { key: 'password', value: 's3cret', type: 'secret' },
        { key: 'host', value: 'h' },
      ])

      it('saves a secret as the importer\'s override for its environment, declaring the key with no shared value', async () => {
        givenEnvironments({})
        const steps: string[] = []

        const result = await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

        expect(valuesIn(ENV_ID)).toEqual({ password: null, host: 'h' })
        expect(overrides.map((o) => [o.environment_id, o.key, o.value])).toEqual([[ENV_ID, 'password', 's3cret']])
        expect(result.secretOverrideCount).toBe(1)
        expect(result.secretOverrideFailedNames).toEqual([])
      })

      it('keeps an override the user already has, and fills an empty one', async () => {
        givenEnvironments({ Staging: [['password', null], ['token', null]] })
        overrides = [override('Staging', 'password', 'mine'), override('Staging', 'token', null)]
        const file = makeEnvFile('Staging', [
          { key: 'password', value: 'theirs', type: 'secret' },
          { key: 'token', value: 't', type: 'secret' },
        ])

        const result = await executeImport(buildImportPlan(null, [file]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(overrides.map((o) => [o.key, o.value])).toEqual([['password', 'mine'], ['token', 't']])
        expect(createVariableOverride).not.toHaveBeenCalled()
        expect(result.secretOverrideCount).toBe(1)
      })

      it('saves no override that would shadow the user\'s all-environments one', async () => {
        givenEnvironments({ Staging: [['password', null]] })
        overrides = [override(null, 'password', 'mine')]

        const result = await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(createVariableOverride).not.toHaveBeenCalled()
        expect(result.secretOverrideCount).toBe(0)
      })

      it('names a secret the server refuses and still finishes', async () => {
        givenEnvironments({ Staging: [] })
        vi.mocked(createVariableOverride).mockRejectedValue(new Error('The key has already been taken.'))
        const steps: string[] = []

        const result = await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

        expect(result.secretOverrideFailedNames).toEqual(['password'])
        expect(result.secretOverrideCount).toBe(0)
        expect(result.selectedEnvironmentId).toBe('Staging')
        expect(valuesIn('Staging')).toEqual({ password: null, host: 'h' })
        expect(steps).toContain('Filled 1 variable in environment "Staging"')
      })

      it('says in the progress line how many secrets it saved as overrides', async () => {
        givenEnvironments({ Staging: [] })
        const steps: string[] = []

        await executeImport(buildImportPlan(null, [makeEnvFile('Staging', [{ key: 'password', value: 's', type: 'secret' }])]), { mode: 'existing', projectId: PROJECT }, (label) => steps.push(label))

        expect(steps).toContain('Environment "Staging" · 1 secret value saved as your override')
      })

      it('switches a Postman secret key to Secret so its values are masked (VAR-SECRET-FLAG)', async () => {
        givenEnvironments({ Staging: [] })

        await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(createEnvironmentVariable).toHaveBeenCalledWith(expect.anything(), { key: 'password', value: null, is_secret: true })
      })

      it('switches an existing key to Secret when the file says it is a secret', async () => {
        givenEnvironments({ Staging: [['password', 'team-value']] })

        await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(updateEnvironmentVariable).toHaveBeenCalledWith(expect.anything(), { is_secret: true })
        expect(valuesIn('Staging')).toEqual({ password: 'team-value', host: 'h' })
      })

      it('saves no override where the environment already has a shared value', async () => {
        givenEnvironments({ Staging: [['password', 'team-value']] })

        const result = await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(valuesIn('Staging')).toEqual({ password: 'team-value', host: 'h' })
        expect(createVariableOverride).not.toHaveBeenCalled()
        expect(result.secretOverrideCount).toBe(0)
      })

      it('names the secrets it couldn\'t save when the overrides can\'t be read, still declaring the keys', async () => {
        givenEnvironments({})
        vi.mocked(listVariableOverrides).mockRejectedValue(new Error('Network error'))

        const result = await executeImport(buildImportPlan(null, [secretFile('Staging')]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(valuesIn(ENV_ID)).toEqual({ password: null, host: 'h' })
        expect(createVariableOverride).not.toHaveBeenCalled()
        expect(result.secretOverrideFailedNames).toEqual(['password'])
      })

      it('reads the overrides only when a file has a secret', async () => {
        givenEnvironments({})

        await executeImport(buildImportPlan(null, [makeEnvFile('Staging', [{ key: 'host', value: 'h' }])]), { mode: 'existing', projectId: PROJECT }, () => {})

        expect(listVariableOverrides).not.toHaveBeenCalled()
      })
    })

    describe('globals', () => {
      const globalsFile = (values: Array<{ key: string; value: string }>) => ({ _postman_variable_scope: 'globals', values })
      let globals: Array<{ id: string; key: string; value: string | null; created_at: string; updated_at: string }>
      beforeEach(() => {
        globals = [
          { id: 'gv-token', key: 'Token', value: 'mine', created_at: '', updated_at: '' },
          { id: 'gv-empty', key: 'locale', value: null, created_at: '', updated_at: '' },
        ]
        vi.mocked(listGlobalVariables).mockImplementation(async () => [...globals])
        vi.mocked(createGlobalVariable).mockImplementation(async (payload) => {
          const row = { id: `gv-${payload.key}`, ...payload, created_at: '', updated_at: '' }
          globals.push(row)
          return row
        })
        vi.mocked(updateGlobalVariable).mockImplementation(async (id, payload) => {
          const row = globals.find((g) => g.id === id)!
          row.value = payload.value ?? null
          return row
        })
      })

      it('adds a globals file to the user\'s Global variables, filling only what has no value, with no project', async () => {
        const plan = buildImportPlan(null, [globalsFile([
          { key: 'token', value: 'theirs' },
          { key: 'locale', value: 'en' },
          { key: 'apiKey', value: 'k' },
          { key: 'baseUrl', value: 'https://x' },
        ])])
        const steps: string[] = []

        const result = await executeImport(plan, null, (label) => steps.push(label))

        expect(globals.map((g) => [g.key, g.value])).toEqual([['Token', 'mine'], ['locale', 'en'], ['apiKey', 'k']])
        expect(result.globalVariableCount).toBe(2)
        expect(result.projectId).toBeNull()
        expect(createProject).not.toHaveBeenCalled()
        expect(steps).toEqual(['Added 2 Global variables'])
      })

      it('imports them before the variable steps, so an empty placeholder never blanks one out', async () => {
        const plan = buildImportPlan(makeCollection({ item: collection.item }), [globalsFile([{ key: 'userId', value: 'u-1' }])])

        await executeImport(plan, { mode: 'existing', projectId: PROJECT }, () => {})

        expect(seeded().map(([, key]) => key)).not.toContain('userId')
      })

      it('names the ones the server refuses and still finishes', async () => {
        vi.mocked(createGlobalVariable).mockRejectedValue(new Error('The key has already been taken.'))

        const result = await executeImport(buildImportPlan(null, [globalsFile([{ key: 'apiKey', value: 'k' }])]), null, () => {})

        expect(result.globalVariableFailedNames).toEqual(['apiKey'])
      })
    })
  })
})

describe('buildImportPlan — turned-off variables and generated values', () => {
  it('lists the turned-off variables of the collection, environment and globals files', () => {
    const col = makeCollection({ variable: [{ key: 'old', value: '1', disabled: true }, { key: 'on', value: '2' }] })
    const files = [
      { name: 'Staging', _postman_variable_scope: 'environment', values: [{ key: 'token', value: 'x', enabled: false }] },
      { name: 'My Workspace Globals', _postman_variable_scope: 'globals', values: [{ key: 'region', value: 'eu', enabled: false }] },
    ]
    const what = IMPORT_CHANGE_TEXT.disabledVariables
    const entry = (subject: string) => ({ group: 'dropped', what, subject, endpointId: null, folderId: null })
    expect(buildImportPlan(col, files).changes).toEqual([
      entry(`${buildImportPlan(col, null).collectionName} (old)`), entry('Staging (token)'), entry('Globals (region)'),
    ])
    expect(buildImportPlan(null, files).changes).toEqual([entry('Staging (token)'), entry('Globals (region)')])
  })

  it('names each request that uses a generated value nothing here generates', () => {
    const col = makeCollection({
      item: [
        {
          name: 'Create',
          request: {
            method: 'POST',
            url: { raw: '/orders?at={{$timestamp}}', query: [{ key: 'at', value: '{{$timestamp}}' }] },
            header: [{ key: 'X-Id', value: '{{$randomFirstName}}' }],
            body: { mode: 'raw', raw: '{"id":"{{$randomUUID}}","who":"{{user}}"}' },
          },
        },
        { name: 'List', request: { method: 'GET', url: { raw: '/orders/{{user}}' } } },
      ],
    })
    const plan = buildImportPlan(col, null)
    expect(plan.changes).toEqual([{
      group: 'changed',
      what: IMPORT_CHANGE_TEXT.generatedValues,
      subject: 'Create ({{$randomUUID}}, {{$randomFirstName}})',
      endpointId: plan.endpoints[0]._id,
      folderId: null,
    }])
  })
})
