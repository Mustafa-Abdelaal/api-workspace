import { describe, it, expect } from 'vitest'
import { buildCurrentFormState, savedFormStateFromEndpoint, diffEndpointFormState, schemaSeedBody, schemaSeedBaseline } from './endpointDraftDiff'
import { parseJsonBodyToFormRows } from '@/lib/serializeBody'
import type { Endpoint } from '@/types/endpoint'
import type { Field } from '@/types/field'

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
  it('reports a changed or cleared wait, and nothing while the tab has not set one', () => {
    const endpoint = makeEndpoint({ wait_seconds: 60 })
    const draft = { method: endpoint.method, url: endpoint.path, headers: [], body: '' }
    const changed = (waitSeconds?: number | null) =>
      diffEndpointFormState(buildCurrentFormState(endpoint, { draft: { ...draft, waitSeconds } }), savedFormStateFromEndpoint(endpoint))
        .filter((c) => c.field === 'waitSeconds')

    expect(changed()).toEqual([])
    expect(changed(60)).toEqual([])
    expect(changed(90)).toEqual([{ field: 'waitSeconds', label: 'Wait up to', before: '60 seconds', after: '90 seconds' }])
    expect(changed(null)).toEqual([{ field: 'waitSeconds', label: 'Wait up to', before: '60 seconds', after: '(default)' }])
  })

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

  it('shows no diff for a compact JSON body saved in Form mode', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"title":"","author":""}', body_mode: 'form' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [
        { id: '1', key: 'title', value: '', enabled: true },
        { id: '2', key: 'author', value: '', enabled: true },
      ],
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(diffEndpointFormState(current, saved)).toEqual([])
    expect(current.body).not.toBe(saved.body)
  })

  it('shows no diff for a compact Form body saved with body_mode null', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"title":"","author":""}', body_mode: null })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [
        { id: '1', key: 'title', value: '', enabled: true },
        { id: '2', key: 'author', value: '', enabled: true },
      ],
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(diffEndpointFormState(current, saved)).toEqual([])
    expect(current.body).not.toBe(saved.body)
  })

  it('still reports a changed value, an added key and reordered keys on a compact Form body', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"a":"1","b":"2"}', body_mode: 'form' })

    const valueChanged = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [
        { id: '1', key: 'a', value: '9', enabled: true },
        { id: '2', key: 'b', value: '2', enabled: true },
      ],
    })
    expect(diffEndpointFormState(valueChanged, savedFormStateFromEndpoint(endpoint)).map((c) => c.field)).toEqual(['body'])

    const keyAdded = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [
        { id: '1', key: 'a', value: '1', enabled: true },
        { id: '2', key: 'b', value: '2', enabled: true },
        { id: '3', key: 'c', value: '3', enabled: true },
      ],
    })
    expect(diffEndpointFormState(keyAdded, savedFormStateFromEndpoint(endpoint)).map((c) => c.field)).toEqual(['body'])

    const keyReordered = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [
        { id: '1', key: 'b', value: '2', enabled: true },
        { id: '2', key: 'a', value: '1', enabled: true },
      ],
    })
    expect(diffEndpointFormState(keyReordered, savedFormStateFromEndpoint(endpoint)).map((c) => c.field)).toEqual(['body'])
  })

  it('compares a Form body that is not JSON as text', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: 'not json', body_mode: 'form' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [{ id: '1', key: 'a', value: '1', enabled: true }],
    })
    const saved = savedFormStateFromEndpoint(endpoint)

    expect(diffEndpointFormState(current, saved).map((c) => c.field)).toEqual(['body'])
  })

  it('still reports whitespace-only differences in Raw mode', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"a":"1"}', body_mode: 'raw' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '{\n  "a": "1"\n}' },
      bodyMode: 'raw',
    })
    const saved = savedFormStateFromEndpoint(endpoint, 'raw')

    expect(diffEndpointFormState(current, saved).map((c) => c.field)).toEqual(['body'])
  })

  it('falls back to text comparison for empty and whitespace-only bodies in Form mode', () => {
    // empty vs whitespace-only — text comparison sees them as different
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '', body_mode: 'form' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [],
    })
    const saved = savedFormStateFromEndpoint(endpoint)
    expect(diffEndpointFormState(current, saved)).toEqual([])

    const endpointWs = makeEndpoint({ method: 'POST', auth_type: 'none', body: '   ', body_mode: 'form' })
    const currentWs = buildCurrentFormState(endpointWs, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [],
    })
    const savedWs = savedFormStateFromEndpoint(endpointWs)
    expect(diffEndpointFormState(currentWs, savedWs).map((c) => c.field)).toEqual(['body'])
  })

  // A new POST endpoint linked to a request schema: no saved body, and the Body Form fills its rows
  // from the schema's fields on first open. That fill is the opening state, not an edit.
  it('shows no diff for a no-body endpoint whose Form holds its request schema fill', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'inherit', body: null, body_mode: null })
    const fields = [
      { id: 'f1', name: 'email', default_value: null },
      { id: 'f2', name: 'role', default_value: 'user' },
    ] as Field[]
    const seedBody = schemaSeedBody(fields)
    expect(JSON.parse(seedBody)).toEqual({ email: '', role: 'user' })
    const rows = parseJsonBodyToFormRows(seedBody) ?? []
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: rows,
    })
    expect(diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint, 'form', seedBody))).toEqual([])
    // Without the fill known, the same rows would read as an edit.
    expect(diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint, 'form')).map((c) => c.field)).toEqual(['body'])
    // A changed value is still an edit.
    const edited = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: rows.map((r) => (r.key === 'email' ? { ...r, value: 'a@b.c' } : r)),
    })
    expect(diffEndpointFormState(edited, savedFormStateFromEndpoint(endpoint, 'form', seedBody)).map((c) => c.field)).toEqual(['body'])
  })

  it('keeps a Form with every filled-in row switched off clean, so Save can clear it', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: null, body_mode: null })
    const fields = [{ id: 'f1', name: 'email', default_value: null }] as Field[]
    const rows = (parseJsonBodyToFormRows(schemaSeedBody(fields)) ?? []).map((r) => ({ ...r, enabled: false }))
    const seed = schemaSeedBaseline(fields, rows)
    expect(seed).toBeUndefined()
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: rows,
    })
    expect(diffEndpointFormState(current, savedFormStateFromEndpoint(endpoint, 'form', seed))).toEqual([])
  })

  it('reports a body change when a value changes type (string to number)', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"id":"1"}', body_mode: 'form' })
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [{ id: '1', key: 'id', value: '1', enabled: true, literal: true }],
    })
    const saved = savedFormStateFromEndpoint(endpoint)
    expect(diffEndpointFormState(current, saved).map((c) => c.field)).toEqual(['body'])
  })

  it('falls back to text comparison for a Form body with a number past JavaScript exact integer precision', () => {
    // 20-digit number — survivesRows returns false, so defaultBodyMode returns 'raw'
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"id":12345678901234567891}', body_mode: 'form' })
    // Build current rows the same way the editor does: parse the saved body into Form rows
    // This produces a literal row with the rounded value (12345678901234567000)
    const savedBodyRows = parseJsonBodyToFormRows(endpoint.body ?? '') ?? []
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: savedBodyRows,
    })
    const saved = savedFormStateFromEndpoint(endpoint)
    // The saved body has a 20-digit number that doesn't survive rows;
    // the current body serializes with the number rounded (12345678901234567000).
    // Without the defaultBodyMode guard, the parsed values compare equal (both parse to 12345678901234567000),
    // so the diff would be [] — incorrectly marking it as saved.
    // With the guard, it falls back to text comparison and correctly reports a body change.
    expect(diffEndpointFormState(current, saved).map((c) => c.field)).toEqual(['body'])
  })

  it('opens a stored Form body the rows cannot hold in Raw, verbatim, and shows no diff', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"id":12345678901234567891}', body_mode: 'form' })
    // The request panel opens the tab on Raw and passes that mode to the saved side.
    const saved = savedFormStateFromEndpoint(endpoint, 'raw')
    expect(saved.bodyMode).toBe('raw')
    expect(saved.body).toBe('{"id":12345678901234567891}')
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '{"id":12345678901234567891}' },
      bodyMode: 'raw',
    })
    expect(current.bodyMode).toBe('raw')
    expect(current.body).toBe('{"id":12345678901234567891}')
    expect(diffEndpointFormState(current, saved)).toEqual([])
  })

  it('keeps a holdable stored Form body in Form on both sides, with no diff', () => {
    const endpoint = makeEndpoint({ method: 'POST', auth_type: 'none', body: '{"a":"1"}', body_mode: 'form' })
    const saved = savedFormStateFromEndpoint(endpoint)
    expect(saved.bodyMode).toBe('form')
    expect(saved.body).toBe('{"a":"1"}')
    const current = buildCurrentFormState(endpoint, {
      draft: { method: 'POST', url: '/users', headers: [], body: '' },
      bodyMode: 'form',
      formRows: [{ id: '1', key: 'a', value: '1', enabled: true }],
    })
    expect(current.bodyMode).toBe('form')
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
