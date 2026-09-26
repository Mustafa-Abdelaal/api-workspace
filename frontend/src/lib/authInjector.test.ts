import { describe, expect, it } from 'vitest'
import {
  buildAuthHeaders,
  buildAuthQueryParams,
  resolveRequestAuthHeaders,
  resolveRequestAuthQueryParams,
  authInjectionKeys,
} from './authInjector'
import type { AuthConfig } from './authInjector'

const VARS = {
  token: 'my-token',
  username: 'alice',
  password: 'secret',
  api_key: 'key-abc',
}

// ── OAuth2 ────────────────────────────────────────────────────────────────────

describe('buildAuthHeaders — oauth2', () => {
  it('sends the stored token from the default token variable with the Bearer prefix', () => {
    expect(buildAuthHeaders({ type: 'oauth2' }, { oauth2_access_token: 'at-1' })).toEqual({ Authorization: 'Bearer at-1' })
  })

  it('reads a custom token variable (a saved {{name}} unwrapped) and header prefix', () => {
    const config: AuthConfig = { type: 'oauth2', token_variable: '{{svc_token}}', scheme: 'Token' }
    expect(buildAuthHeaders(config, { svc_token: 'at-2' })).toEqual({ Authorization: 'Token at-2' })
  })

  it('sends nothing before a token is stored', () => {
    expect(buildAuthHeaders({ type: 'oauth2' }, {})).toEqual({})
  })
})

// ── Bearer ────────────────────────────────────────────────────────────────────

describe('buildAuthHeaders — bearer', () => {
  it('returns Authorization: Bearer {token} when token variable is present', () => {
    const result = buildAuthHeaders({ type: 'bearer' }, VARS)
    expect(result).toEqual({ Authorization: 'Bearer my-token' })
  })

  it('returns empty object when the token variable is absent from scope', () => {
    const result = buildAuthHeaders({ type: 'bearer' }, {})
    expect(result).toEqual({})
  })

  it('uses a custom tokenVariable name when provided', () => {
    const result = buildAuthHeaders(
      { type: 'bearer', tokenVariable: 'access_token' },
      { access_token: 'custom-tok' },
    )
    expect(result).toEqual({ Authorization: 'Bearer custom-tok' })
  })

  it('returns empty object when the custom tokenVariable is absent', () => {
    const result = buildAuthHeaders({ type: 'bearer', tokenVariable: 'access_token' }, VARS)
    expect(result).toEqual({})
  })

  // ── Custom scheme (audit F-A3) ─────────────────────────────────────────────
  // No auth type expressed DRF's `Token`/a custom `ApiKey` prefix — the scheme was
  // hardcoded to 'Bearer'.

  it('uses a custom scheme prefix when provided', () => {
    const result = buildAuthHeaders({ type: 'bearer', scheme: 'Token' }, VARS)
    expect(result).toEqual({ Authorization: 'Token my-token' })
  })

  it('applies a custom scheme to the legacy tokenVariable lookup path too', () => {
    const result = buildAuthHeaders(
      { type: 'bearer', scheme: 'ApiKey', tokenVariable: 'access_token' },
      { access_token: 'custom-tok' },
    )
    expect(result).toEqual({ Authorization: 'ApiKey custom-tok' })
  })

  it('defaults to Bearer when scheme is an empty/whitespace-only string', () => {
    expect(buildAuthHeaders({ type: 'bearer', scheme: '' }, VARS)).toEqual({ Authorization: 'Bearer my-token' })
    expect(buildAuthHeaders({ type: 'bearer', scheme: '   ' }, VARS)).toEqual({ Authorization: 'Bearer my-token' })
  })
})

// ── Basic ─────────────────────────────────────────────────────────────────────

describe('buildAuthHeaders — basic', () => {
  it('returns Authorization: Basic {base64} for username + password', () => {
    const result = buildAuthHeaders({ type: 'basic' }, VARS)
    const expected = `Basic ${btoa('alice:secret')}`
    expect(result).toEqual({ Authorization: expected })
  })

  it('returns empty object when username is absent', () => {
    const result = buildAuthHeaders({ type: 'basic' }, { password: 'secret' })
    expect(result).toEqual({})
  })

  it('encodes correctly when password is absent (empty string password)', () => {
    const result = buildAuthHeaders({ type: 'basic' }, { username: 'alice' })
    expect(result).toEqual({ Authorization: `Basic ${btoa('alice:')}` })
  })

  it('uses custom usernameVariable and passwordVariable when provided', () => {
    const vars = { u: 'bob', p: 'pass' }
    const result = buildAuthHeaders(
      { type: 'basic', usernameVariable: 'u', passwordVariable: 'p' },
      vars,
    )
    expect(result).toEqual({ Authorization: `Basic ${btoa('bob:pass')}` })
  })
})

// ── API Key ───────────────────────────────────────────────────────────────────

describe('buildAuthHeaders — api_key', () => {
  it('returns X-API-Key header by default when api_key variable is present', () => {
    const result = buildAuthHeaders({ type: 'api_key' }, VARS)
    expect(result).toEqual({ 'X-API-Key': 'key-abc' })
  })

  it('returns empty object when api_key variable is absent', () => {
    const result = buildAuthHeaders({ type: 'api_key' }, {})
    expect(result).toEqual({})
  })

  it('uses a custom keyVariable name when provided', () => {
    const result = buildAuthHeaders(
      { type: 'api_key', keyVariable: 'my_key' },
      { my_key: 'xyz' },
    )
    expect(result).toEqual({ 'X-API-Key': 'xyz' })
  })

  it('uses a custom keyHeader name when provided', () => {
    const result = buildAuthHeaders(
      { type: 'api_key', keyHeader: 'Authorization' },
      { api_key: 'abc' },
    )
    expect(result).toEqual({ Authorization: 'abc' })
  })

  // ── {{variable}} form (audit F-A2) ──────────────────────────────────────────
  // The Key-variable field is a `VariableInput` with suggestions, so picking from its
  // own dropdown writes `{{apiKey}}`. That used to fall through a bare map lookup and
  // send no header at all.

  it('interpolates a keyVariable written in {{variable}} form', () => {
    const result = buildAuthHeaders(
      { type: 'api_key', keyVariable: '{{my_key}}' },
      { my_key: 'xyz' },
    )
    expect(result).toEqual({ 'X-API-Key': 'xyz' })
  })

  it('supports a {{variable}} keyVariable combined with a custom keyHeader', () => {
    const result = buildAuthHeaders(
      { type: 'api_key', keyVariable: '{{my_key}}', keyHeader: 'X-Tenant-Key' },
      { my_key: 'xyz' },
    )
    expect(result).toEqual({ 'X-Tenant-Key': 'xyz' })
  })

  it('interpolates a keyVariable template mixing literal text and a reference', () => {
    const result = buildAuthHeaders(
      { type: 'api_key', keyVariable: 'prefix-{{my_key}}' },
      { my_key: 'xyz' },
    )
    expect(result).toEqual({ 'X-API-Key': 'prefix-xyz' })
  })

  it('leaves an unresolved {{variable}} marker in place, exactly as bearer/basic do', () => {
    // `interpolate` preserves unmatched markers rather than blanking them, so the literal
    // token reaches the wire and is visible in the Headers preview — the same behaviour
    // `bearer` has always had. Deliberately consistent, not a separate policy per type.
    expect(buildAuthHeaders({ type: 'api_key', keyVariable: '{{missing}}' }, VARS))
      .toEqual({ 'X-API-Key': '{{missing}}' })
    expect(buildAuthHeaders({ type: 'bearer', token: '{{missing}}' }, VARS))
      .toEqual({ Authorization: 'Bearer {{missing}}' })
  })

  it('still treats a bare keyVariable as a variable name, not a literal value', () => {
    const result = buildAuthHeaders({ type: 'api_key', keyVariable: 'api_key' }, VARS)
    expect(result).toEqual({ 'X-API-Key': 'key-abc' })
  })

  // ── Query-param location (audit F-A3) ───────────────────────────────────────
  // `api_key` could only ever be a header — no way to express `?api_key=...`.

  it('returns empty object (no header) when keyLocation is query', () => {
    const result = buildAuthHeaders({ type: 'api_key', keyLocation: 'query' }, VARS)
    expect(result).toEqual({})
  })
})

// ── API Key — query-param location ─────────────────────────────────────────────

describe('buildAuthQueryParams', () => {
  it('returns empty object for non-api_key types', () => {
    expect(buildAuthQueryParams({ type: 'bearer' }, VARS)).toEqual({})
    expect(buildAuthQueryParams({ type: 'basic' }, VARS)).toEqual({})
    expect(buildAuthQueryParams({ type: 'none' }, VARS)).toEqual({})
  })

  it('returns empty object for api_key configs not in query mode (default is header)', () => {
    expect(buildAuthQueryParams({ type: 'api_key' }, VARS)).toEqual({})
    expect(buildAuthQueryParams({ type: 'api_key', keyLocation: 'header' }, VARS)).toEqual({})
  })

  it('returns a default `api_key` query param when keyLocation is query', () => {
    const result = buildAuthQueryParams({ type: 'api_key', keyLocation: 'query' }, VARS)
    expect(result).toEqual({ api_key: 'key-abc' })
  })

  it('returns empty object when the key variable is absent from scope', () => {
    const result = buildAuthQueryParams({ type: 'api_key', keyLocation: 'query' }, {})
    expect(result).toEqual({})
  })

  it('uses a custom keyParamName when provided', () => {
    const result = buildAuthQueryParams(
      { type: 'api_key', keyLocation: 'query', keyParamName: 'token' },
      VARS,
    )
    expect(result).toEqual({ token: 'key-abc' })
  })

  it('uses a custom keyVariable and interpolates a {{variable}} form, matching the header path', () => {
    expect(
      buildAuthQueryParams({ type: 'api_key', keyLocation: 'query', keyVariable: 'my_key' }, { my_key: 'xyz' }),
    ).toEqual({ api_key: 'xyz' })
    expect(
      buildAuthQueryParams({ type: 'api_key', keyLocation: 'query', keyVariable: '{{my_key}}' }, { my_key: 'xyz' }),
    ).toEqual({ api_key: 'xyz' })
  })
})

// ── None ──────────────────────────────────────────────────────────────────────

describe('buildAuthHeaders — none', () => {
  it('returns an empty object', () => {
    expect(buildAuthHeaders({ type: 'none' }, VARS)).toEqual({})
  })
})

// ── resolveRequestAuthHeaders ──────────────────────────────────────────────────

describe('resolveRequestAuthHeaders', () => {
  it('returns empty object when an explicit Authorization header is already present', () => {
    const result = resolveRequestAuthHeaders('bearer', { type: 'bearer' }, null, null, true, VARS)
    expect(result).toEqual({})
  })

  it('injects bearer headers for a direct (non-inherit) auth type', () => {
    const result = resolveRequestAuthHeaders('bearer', { type: 'bearer', token: 'my-token' }, null, null, false, {})
    expect(result).toEqual({ Authorization: 'Bearer my-token' })
  })

  it('returns empty object for auth type none', () => {
    const result = resolveRequestAuthHeaders('none', null, null, null, false, VARS)
    expect(result).toEqual({})
  })

  it('returns empty object when auth type is null/undefined (unconfigured)', () => {
    expect(resolveRequestAuthHeaders(null, null, null, null, false, VARS)).toEqual({})
    expect(resolveRequestAuthHeaders(undefined, undefined, null, null, false, VARS)).toEqual({})
  })

  it('resolves inherit to the project default auth type/config', () => {
    const result = resolveRequestAuthHeaders(
      'inherit',
      null,
      'bearer',
      { type: 'bearer', token: 'inherited-token' },
      false,
      {},
    )
    expect(result).toEqual({ Authorization: 'Bearer inherited-token' })
  })

  it('returns empty object when inherit resolves to no project default', () => {
    const result = resolveRequestAuthHeaders('inherit', null, null, null, false, VARS)
    expect(result).toEqual({})
  })

  it('returns empty object when inherit resolves to a project default of none', () => {
    const result = resolveRequestAuthHeaders('inherit', null, 'none', null, false, VARS)
    expect(result).toEqual({})
  })

  it('interpolates {{variable}} references in the resolved config against the given variable map', () => {
    const result = resolveRequestAuthHeaders(
      'bearer',
      { type: 'bearer', token: '{{authToken}}' },
      null,
      null,
      false,
      { authToken: 'resolved-value' },
    )
    expect(result).toEqual({ Authorization: 'Bearer resolved-value' })
  })

  // ── Type-less auth_config (audit F-A8) ──────────────────────────────────────
  // A config object present but missing its own `type` key (e.g. every Postman-imported
  // bearer endpoint, whose importer sets auth_type but never auth_config.type) used to
  // fall through buildAuthHeaders' `default: {}` branch, silently sending no auth while
  // the UI still showed "Bearer Token" configured.

  it('still resolves auth when authConfig is present but missing its own type field', () => {
    const result = resolveRequestAuthHeaders(
      'bearer',
      { token: 'my-token' } as AuthConfig,
      null,
      null,
      false,
      {},
    )
    expect(result).toEqual({ Authorization: 'Bearer my-token' })
  })

  it('still resolves an inherited config missing its own type field', () => {
    const result = resolveRequestAuthHeaders(
      'inherit',
      null,
      'bearer',
      { token: 'inherited-token' } as AuthConfig,
      false,
      {},
    )
    expect(result).toEqual({ Authorization: 'Bearer inherited-token' })
  })
})

// ── resolveRequestAuthQueryParams ───────────────────────────────────────────────

describe('resolveRequestAuthQueryParams', () => {
  it('returns empty object for auth type none/unconfigured', () => {
    expect(resolveRequestAuthQueryParams('none', null, null, null, VARS)).toEqual({})
    expect(resolveRequestAuthQueryParams(null, null, null, null, VARS)).toEqual({})
  })

  it('returns empty object for a header-mode api_key config (the default)', () => {
    const result = resolveRequestAuthQueryParams('api_key', { type: 'api_key' }, null, null, VARS)
    expect(result).toEqual({})
  })

  it('returns query params for a query-mode api_key config', () => {
    const result = resolveRequestAuthQueryParams(
      'api_key',
      { type: 'api_key', keyLocation: 'query' },
      null,
      null,
      VARS,
    )
    expect(result).toEqual({ api_key: 'key-abc' })
  })

  it('resolves inherit to the project default config', () => {
    const result = resolveRequestAuthQueryParams(
      'inherit',
      null,
      'api_key',
      { type: 'api_key', keyLocation: 'query', keyParamName: 'key' },
      VARS,
    )
    expect(result).toEqual({ key: 'key-abc' })
  })

  it('does not suppress on an explicit Authorization header the way resolveRequestAuthHeaders does', () => {
    // Query-string auth never collides with a header row, so there is no
    // hasExplicitAuthHeader-equivalent parameter to pass here.
    const result = resolveRequestAuthQueryParams(
      'api_key',
      { type: 'api_key', keyLocation: 'query' },
      null,
      null,
      VARS,
    )
    expect(result).toEqual({ api_key: 'key-abc' })
  })
})

describe('authInjectionKeys', () => {
  it('reports Authorization for bearer and basic', () => {
    expect(authInjectionKeys('bearer', { type: 'bearer', token: '{{token}}' }, null, null)).toEqual({ headers: ['Authorization'], query: [] })
    expect(authInjectionKeys('basic', { type: 'basic', username: 'u' }, null, null)).toEqual({ headers: ['Authorization'], query: [] })
  })

  it('reports Authorization for oauth2, so History masks the token', () => {
    expect(authInjectionKeys('oauth2', { type: 'oauth2' }, null, null)).toEqual({ headers: ['Authorization'], query: [] })
    expect(authInjectionKeys('inherit', null, 'oauth2', { type: 'oauth2' })).toEqual({ headers: ['Authorization'], query: [] })
  })

  it("reports an API key's configured header or query param name", () => {
    expect(authInjectionKeys('api_key', { type: 'api_key', keyHeader: 'X-Key' }, null, null)).toEqual({ headers: ['X-Key'], query: [] })
    expect(authInjectionKeys('api_key', { type: 'api_key' }, null, null)).toEqual({ headers: ['X-API-Key'], query: [] })
    expect(authInjectionKeys('api_key', { type: 'api_key', keyLocation: 'query', keyParamName: 'key' }, null, null)).toEqual({ headers: [], query: ['key'] })
  })

  it("resolves 'inherit' against the project default, and reports nothing for none", () => {
    expect(authInjectionKeys('inherit', null, 'api_key', { type: 'api_key', keyHeader: 'X-Proj' })).toEqual({ headers: ['X-Proj'], query: [] })
    expect(authInjectionKeys('inherit', null, null, null)).toEqual({ headers: [], query: [] })
    expect(authInjectionKeys('none', null, 'bearer', { type: 'bearer' })).toEqual({ headers: [], query: [] })
  })
})
