import { describe, it, expect } from 'vitest'
import { buildCurrentFormState, savedFormStateFromEndpoint, diffEndpointFormState } from './endpointDraftDiff'
import type { Endpoint } from '@/types/endpoint'

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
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
    auth_type: 'bearer',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('endpointDraftDiff', () => {
  // The exact false-positive this module was built to fix: a tab that has just been
  // opened (draft freshly seeded, nothing edited) must never show as dirty, even when
  // the endpoint's auth_config is `null` and the draft's own auth config has already
  // been run through `migrateAuthConfig` (which fills in `undefined` fields).
  it('shows no diff for an untouched, freshly-seeded draft', () => {
    const endpoint = makeEndpoint({ auth_type: 'bearer', auth_config: null })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'GET', url: '/users', headers: [], body: '' },
      queryParamDraft: [],
      pathParamDraft: {},
      authDraft: { authType: 'bearer', config: { type: 'bearer' } },
      bodyMode: undefined,
      formRows: undefined,
      urlencodedRows: undefined,
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(diffEndpointFormState(current, saved)).toEqual([])
  })

  it('shows no diff for a body saved as Raw that opens in Form', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"email":"a@b.co","age":31}', body_mode: 'raw' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: endpoint.body ?? '' },
      bodyMode: 'form',
      formRows: [
        { id: '1', key: 'email', value: 'a@b.co', enabled: true },
        { id: '2', key: 'age', value: '31', enabled: true, literal: true },
      ],
    })

    expect(savedFormStateFromEndpoint(endpoint).bodyMode).toBe('form')
    expect(diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint, 'form'))).toEqual([])
  })

  it('shows no diff for a JSON body the user saved from Raw', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"email":"a@b.co"}', body_mode: 'raw' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '{"email":"a@b.co"}' },
      bodyMode: 'raw',
    })

    expect(diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint, 'raw'))).toEqual([])
  })

  it('shows no diff when nothing at all has been drafted yet (pure fallback to the endpoint)', () => {
    const endpoint = makeEndpoint({ method: 'POST', path: '/orders', auth_type: 'none' })
    const current = buildCurrentFormState(endpoint, {})
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(diffEndpointFormState(current, saved)).toEqual([])
  })

  it('reports a method change', () => {
    const endpoint = makeEndpoint({ method: 'GET' })
    const current = buildCurrentFormState(endpoint, { draft: { method: 'POST', url: '/users', headers: [], body: '' } })
    const saved = savedFormStateFromEndpoint(endpoint)

    const changes = diffEndpointFormState(current, saved)
    expect(changes).toEqual([{ field: 'method', label: 'Method', before: 'GET', after: 'POST' }])
  })

  it('reports a path change, ignoring an appended query string', () => {
    const endpoint = makeEndpoint({ path: '/users' })
    const current = buildCurrentFormState(endpoint, { draft: { method: 'GET', url: '/users/mine?x=1', headers: [], body: '' } })
    const saved = savedFormStateFromEndpoint(endpoint)

    const changes = diffEndpointFormState(current, saved)
    expect(changes).toEqual([{ field: 'path', label: 'Path', before: '/users', after: '/users/mine' }])
  })

  it('reports a header change', () => {
    const endpoint = makeEndpoint({ headers: [{ key: 'X-A', value: '1', enabled: true }] })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'GET', url: '/users', headers: [{ id: 'h1', key: 'X-A', value: '2', enabled: true }], body: '' },
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    const changes = diffEndpointFormState(current, saved)
    expect(changes.map((c) => c.field)).toEqual(['headers'])
  })

  it('describes a newly-added, not-yet-named header row rather than showing "(none) -> (none)"', () => {
    const endpoint = makeEndpoint({ headers: [] })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'GET', url: '/users', headers: [{ id: 'h1', key: '', value: '', enabled: true }], body: '' },
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    const [change] = diffEndpointFormState(current, saved)
    expect(change.field).toBe('headers')
    expect(change.before).toBe('(none)')
    expect(change.after).not.toBe('(none)')
    expect(change.after).toContain('(unnamed)')
  })

  it('reports an auth change when the auth type itself is switched', () => {
    const endpoint = makeEndpoint({ auth_type: 'none', auth_config: null })
    const current = buildCurrentFormState(endpoint, {
      authDraft: { authType: 'bearer', config: { type: 'bearer', token: '{{token}}' } },
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    const changes = diffEndpointFormState(current, saved)
    expect(changes).toEqual([{ field: 'auth', label: 'Auth', before: 'No Auth', after: 'Bearer Token ({{token}})' }])
  })

  it('labels an OAuth 2.0 auth change by its type and token URL', () => {
    const endpoint = makeEndpoint({ auth_type: 'none', auth_config: null })
    const current = buildCurrentFormState(endpoint, {
      authDraft: { authType: 'oauth2', config: { type: 'oauth2', token_url: 'https://auth.test/token' } },
    })

    const changes = diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint))
    expect(changes).toEqual([{ field: 'auth', label: 'Auth', before: 'No Auth', after: 'OAuth 2.0 (https://auth.test/token)' }])
  })

  it('reports a body change for Form-mode rows', () => {
    const endpoint = makeEndpoint({ body: null, body_mode: 'form' })
    const current = buildCurrentFormState(endpoint, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'email', value: 'ada@example.com', enabled: true }],
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    const changes = diffEndpointFormState(current, saved)
    expect(changes.map((c) => c.field)).toEqual(['body'])
  })

  it('does not report a body change when the re-serialized rows match the persisted body byte-for-byte', () => {
    const endpoint = makeEndpoint({ body: JSON.stringify({ name: 'Ada' }, null, 2), body_mode: 'form' })
    const current = buildCurrentFormState(endpoint, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'name', value: 'Ada', enabled: true }],
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(diffEndpointFormState(current, saved)).toEqual([])
  })

  // ADR 038 §4: a source-managed endpoint's contract samples are sent, but only the team's
  // values are saved — so the merged-in samples alone never make the tab unsaved.
  it('leaves untouched contract samples out of the saved body', () => {
    const endpoint = makeEndpoint({ body: JSON.stringify({ name: 'Ada' }, null, 2), body_mode: 'form' })
    const sample = { id: 'r2', key: 'age', value: '0', enabled: true, literal: true, sample: true }
    const opened = buildCurrentFormState(endpoint, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'name', value: 'Ada', enabled: true }, sample],
    })
    expect(diffEndpointFormState(opened, savedFormStateFromEndpoint(endpoint))).toEqual([])

    const edited = buildCurrentFormState(endpoint, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'name', value: 'Ada', enabled: true }, { ...sample, value: '7', sample: undefined }],
    })
    expect(JSON.parse(edited.body)).toEqual({ name: 'Ada', age: 7 })
  })

  it('tolerates a null header/query-param key or value instead of crashing', () => {
    const endpoint = makeEndpoint({
      headers: [{ key: null as unknown as string, value: null as unknown as string, enabled: true }],
      query_params: [{ key: null as unknown as string, value: null as unknown as string, enabled: true }],
    })
    const current = buildCurrentFormState(endpoint, {})
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(() => diffEndpointFormState(current, saved)).not.toThrow()
    expect(diffEndpointFormState(current, saved)).toEqual([])
  })

  // ADR 034: extraction rules are saved with the endpoint, so they count as unsaved changes.
  it('shows no diff for rules seeded from the endpoint', () => {
    const endpoint = makeEndpoint({ chain_rules: [{ json_path: '$.data.token', variable_key: 'token', scope: 'env' }] })
    const current = buildCurrentFormState(endpoint, {
      chainRules: [{ id: 'r1', jsonPath: '$.data.token', variableKey: 'token', scope: 'env' }],
    })

    expect(diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint))).toEqual([])
  })

  // PR 16096 review: MySQL's JSON column returns keys as scope, json_path, variable_key.
  it('shows no diff for saved rules whose keys come back in another order', () => {
    const endpoint = makeEndpoint({ chain_rules: [{ scope: 'env', json_path: '$.data.token', variable_key: 'token' }] })

    expect(diffEndpointFormState(buildCurrentFormState(endpoint, {}), savedFormStateFromEndpoint(endpoint))).toEqual([])
    const seeded = buildCurrentFormState(endpoint, {
      chainRules: [{ id: 'r1', jsonPath: '$.data.token', variableKey: 'token', scope: 'env' }],
    })
    expect(diffEndpointFormState(seeded, savedFormStateFromEndpoint(endpoint))).toEqual([])
  })

  it('reports an added rule as an Extractions change and ignores an incomplete one', () => {
    const endpoint = makeEndpoint({ chain_rules: null })
    const current = buildCurrentFormState(endpoint, {
      chainRules: [
        { id: 'r1', jsonPath: '$.data.token', variableKey: 'token', scope: 'env' },
        { id: 'r2', jsonPath: '', variableKey: '', scope: 'env' },
      ],
    })

    expect(current.chainRules).toEqual([{ json_path: '$.data.token', variable_key: 'token', scope: 'env' }])
    const [change] = diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint))
    expect(change).toMatchObject({ field: 'chainRules', label: 'Extractions', before: '(none)', after: '$.data.token → token (env)' })
  })

  // F24-RUN: a source-managed endpoint's method, path and query keys are tried in Send, never saved.
  describe('on a source-managed endpoint', () => {
    const synced = makeEndpoint({
      path: '/users/:id',
      path_params: { id: '7' },
      query_params: [
        { key: 'status', value: 'open', enabled: true },
        { key: 'tag', value: 'a', enabled: true },
        { key: 'tag', value: 'b', enabled: false },
      ],
      source: { key: 'GET /users/{id}', removed_at: null },
    })

    it('keeps the saved method, path and query keys, and takes values and on/off by key', () => {
      const current = buildCurrentFormState(synced, {
        draft: { method: 'DELETE', url: '/users/:id/extra?state=x&tag=c', headers: [], body: '' },
        pathParamDraft: { id: '8' },
        queryParamDraft: [
          { key: 'state', value: 'x', enabled: true }, // `status` renamed: not saved
          { key: 'tag', value: 'c', enabled: true },
          { key: 'tag', value: 'd', enabled: true },
          { key: 'debug', value: '1', enabled: true }, // added: not saved
        ],
        sourceManaged: true,
      })

      expect(current.method).toBe('GET')
      expect(current.path).toBe('/users/:id')
      expect(current.pathParams).toEqual({ id: '8' })
      expect(current.queryParams).toEqual([
        { key: 'status', value: 'open', enabled: true },
        { key: 'tag', value: 'c', enabled: true },
        { key: 'tag', value: 'd', enabled: true },
      ])
    })

    it('shows no diff when only the method, path or query keys changed', () => {
      const current = buildCurrentFormState(synced, {
        draft: { method: 'POST', url: '/people/:id?status=open&tag=a&extra=1', headers: [], body: '' },
        queryParamDraft: [
          { key: 'status', value: 'open', enabled: true },
          { key: 'tag', value: 'a', enabled: true },
          { key: 'tag', value: 'b', enabled: false },
          { key: 'extra', value: '1', enabled: true },
        ],
        sourceManaged: true,
      })

      expect(diffEndpointFormState(current, savedFormStateFromEndpoint(synced))).toEqual([])
    })

    it('still reports a query value change', () => {
      const current = buildCurrentFormState(synced, {
        draft: { method: 'GET', url: '/users/:id?status=closed', headers: [], body: '' },
        queryParamDraft: [{ key: 'status', value: 'closed', enabled: true }],
        sourceManaged: true,
      })

      expect(diffEndpointFormState(current, savedFormStateFromEndpoint(synced)).map((c) => c.field)).toEqual(['queryParams'])
    })

    it('saves everything as edited on a hand-made endpoint', () => {
      const current = buildCurrentFormState(synced, {
        draft: { method: 'POST', url: '/people/:id', headers: [], body: '' },
        queryParamDraft: [{ key: 'extra', value: '1', enabled: true }],
      })

      expect(current.method).toBe('POST')
      expect(current.path).toBe('/people/:id')
      expect(current.queryParams).toEqual([{ key: 'extra', value: '1', enabled: true }])
    })
  })
})
