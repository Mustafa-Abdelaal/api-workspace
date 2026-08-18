import { describe, expect, it } from 'vitest'
import { buildAuthHeaders, resolveRequestAuthHeaders } from './authInjector'

const VARS = {
  token: 'my-token',
  username: 'alice',
  password: 'secret',
  api_key: 'key-abc',
}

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
})
