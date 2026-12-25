import { describe, expect, it } from 'vitest'
import { interpolate, buildVariableMap, buildOverrideMap, applicableOverrides, unwrapVariableKey, resolveBaseUrlSource, resolveEffectiveBaseUrl, isReservedBaseUrlKey, buildEnvironmentScope, usesProjectDefault } from './interpolation'
import type { NamedVariableScopes } from './interpolation'

// ── Core substitution ─────────────────────────────────────────────────────────

describe('interpolate', () => {
  it('replaces a single variable marker with its value', () => {
    expect(interpolate('{{base_url}}/users', [{ base_url: 'https://api.example.com' }])).toBe(
      'https://api.example.com/users',
    )
  })

  it('replaces multiple distinct markers in one string', () => {
    const result = interpolate('{{scheme}}://{{host}}/{{path}}', [
      { scheme: 'https', host: 'api.example.com', path: 'v1/users' },
    ])
    expect(result).toBe('https://api.example.com/v1/users')
  })

  it('replaces the same marker appearing more than once', () => {
    expect(interpolate('{{x}} and {{x}}', [{ x: 'foo' }])).toBe('foo and foo')
  })

  it('returns the template unchanged when no markers are present', () => {
    expect(interpolate('https://api.example.com/users', [{ base_url: 'x' }])).toBe(
      'https://api.example.com/users',
    )
  })

  it('returns an empty string unchanged', () => {
    expect(interpolate('', [{ base_url: 'x' }])).toBe('')
  })

  // ── Passthrough for unresolved markers ─────────────────────────────────────

  it('leaves an unresolved marker in place when no scope has the key', () => {
    expect(interpolate('{{unknown}}/path', [{ other: 'value' }])).toBe('{{unknown}}/path')
  })

  it('resolves known markers and leaves unknown markers in place in the same string', () => {
    expect(interpolate('{{host}}/{{missing}}', [{ host: 'api.example.com' }])).toBe(
      'api.example.com/{{missing}}',
    )
  })

  it('leaves markers in place when scopes array is empty', () => {
    expect(interpolate('{{base_url}}/users', [])).toBe('{{base_url}}/users')
  })

  // ── Value edge cases ───────────────────────────────────────────────────────

  it('substitutes a value containing spaces', () => {
    expect(interpolate('{{token}}', [{ token: 'Bearer my secret token' }])).toBe(
      'Bearer my secret token',
    )
  })

  it('substitutes a value that is a number string', () => {
    expect(interpolate('page={{page}}', [{ page: '42' }])).toBe('page=42')
  })

  it('substitutes a value containing special characters (URL chars)', () => {
    expect(interpolate('{{url}}', [{ url: 'https://a.com/b?c=1&d=2#e' }])).toBe(
      'https://a.com/b?c=1&d=2#e',
    )
  })

  it('substitutes an empty-string value', () => {
    expect(interpolate('prefix-{{suffix}}', [{ suffix: '' }])).toBe('prefix-')
  })

  // ── Key trimming ──────────────────────────────────────────────────────────

  it('trims whitespace from marker keys so {{ base_url }} resolves as "base_url"', () => {
    expect(interpolate('{{ base_url }}', [{ base_url: 'https://api.example.com' }])).toBe(
      'https://api.example.com',
    )
  })

  // ── Scope priority ────────────────────────────────────────────────────────

  it('uses the first scope that contains the key (highest priority wins)', () => {
    const result = interpolate('{{token}}', [
      { token: 'env-token' },
      { token: 'global-token' },
    ])
    expect(result).toBe('env-token')
  })

  it('falls through to the second scope when the first does not contain the key', () => {
    const result = interpolate('{{token}}', [
      { other: 'value' },
      { token: 'global-token' },
    ])
    expect(result).toBe('global-token')
  })

  it('falls through to the third scope correctly', () => {
    const result = interpolate('{{token}}', [{}, {}, { token: 'deep-token' }])
    expect(result).toBe('deep-token')
  })
})

// ── resolveBaseUrlSource / resolveEffectiveBaseUrl (audit F-B2) ────────────────
// The original 3-value BaseUrlSource ('project' | 'environment-override' | 'none')
// collapsed every variable-scope win into one label, so the chip blamed "this
// environment" even when a session override or a global variable was the one
// actually winning. These cases assert each scope is named correctly.
//
// There is deliberately no Project- or Environment-scope case here (2026-09-12) — a
// project has exactly one Base URL, `project.base_url` (the 'project' source below).
// Neither a Project- nor an Environment-scope variable named `baseUrl` is a second,
// independently overriding value — a different host per environment via this key is
// not a supported concept anymore. `useProjectVariableList`/`useEnvironmentVariableList`
// filter any such row out before it ever reaches these scopes (see
// `isReservedBaseUrlKey`).

function emptyScopes(): NamedVariableScopes {
  return { session: {}, global: {} }
}

describe('resolveBaseUrlSource', () => {
  it('reports "project" when only the project.base_url field is set', () => {
    const source = resolveBaseUrlSource('https://api.example.com', emptyScopes())
    expect(source).toBe('project')
  })

  it('reports "session" when a session override provides baseUrl', () => {
    const scopes = { ...emptyScopes(), session: { baseUrl: 'localhost:9000' } }
    expect(resolveBaseUrlSource('https://api.example.com', scopes)).toBe('session')
  })

  it('reports "global" when a global variable provides baseUrl', () => {
    const scopes = { ...emptyScopes(), global: { baseUrl: 'rx-global.isupply.tech' } }
    expect(resolveBaseUrlSource('https://api.example.com', scopes)).toBe('global')
  })

  it('reports "none" when nothing is set', () => {
    expect(resolveBaseUrlSource('', emptyScopes())).toBe('none')
  })

  it('prefers session over global when both have baseUrl', () => {
    const scopes = { ...emptyScopes(), session: { baseUrl: 'session-wins-over-global' }, global: { baseUrl: 'loses' } }
    expect(resolveBaseUrlSource('https://api.example.com', scopes)).toBe('session')
  })

  it('reports "project" (templated) instead of a variable scope when project.base_url references {{baseUrl}}', () => {
    const scopes = { ...emptyScopes(), global: { baseUrl: 'rx-global.isupply.tech' } }
    expect(resolveBaseUrlSource('https://{{baseUrl}}/api', scopes)).toBe('project')
    expect(resolveEffectiveBaseUrl('https://{{baseUrl}}/api', [scopes.session, scopes.global])).toBe(
      'https://rx-global.isupply.tech/api',
    )
  })
})

// ── isReservedBaseUrlKey ────────────────────────────────────────────────────────

describe('isReservedBaseUrlKey', () => {
  it('is true only for the exact key "baseUrl"', () => {
    expect(isReservedBaseUrlKey('baseUrl')).toBe(true)
  })

  it('trims surrounding whitespace before comparing', () => {
    expect(isReservedBaseUrlKey('  baseUrl  ')).toBe(true)
  })

  it('is false for a near-miss casing/separator variant', () => {
    expect(isReservedBaseUrlKey('base_url')).toBe(false)
    expect(isReservedBaseUrlKey('baseURL')).toBe(false)
    expect(isReservedBaseUrlKey('BaseUrl')).toBe(false)
  })

  it('is false for an unrelated key', () => {
    expect(isReservedBaseUrlKey('tenant')).toBe(false)
  })
})

// ── buildVariableMap ──────────────────────────────────────────────────────────

describe('buildVariableMap', () => {
  it('converts rows into a key→value map', () => {
    const map = buildVariableMap([
      { key: 'host', value: 'api.example.com' },
      { key: 'token', value: 'abc123' },
    ])
    expect(map).toEqual({ host: 'api.example.com', token: 'abc123' })
  })

  it('trims whitespace from keys', () => {
    const map = buildVariableMap([{ key: '  host  ', value: 'api.example.com' }])
    expect(map).toHaveProperty('host', 'api.example.com')
    expect(map).not.toHaveProperty('  host  ')
  })

  it('omits rows with empty or whitespace-only keys', () => {
    const map = buildVariableMap([
      { key: '', value: 'orphan' },
      { key: '   ', value: 'also orphan' },
      { key: 'valid', value: 'kept' },
    ])
    expect(Object.keys(map)).toEqual(['valid'])
  })

  it('returns an empty map for an empty array', () => {
    expect(buildVariableMap([])).toEqual({})
  })

  it('last-writer-wins when duplicate keys exist', () => {
    const map = buildVariableMap([
      { key: 'x', value: 'first' },
      { key: 'x', value: 'second' },
    ])
    expect(map['x']).toBe('second')
  })
})

// ── unwrapVariableKey (audit F-A2 / F-A5) ──────────────────────────────────────
// Fields typed as a variable *name* but rendered as a `VariableInput` with suggestions
// hand back `{{token}}` when the user picks from the dropdown.

describe('unwrapVariableKey', () => {
  it('strips a single {{…}} wrapper', () => {
    expect(unwrapVariableKey('{{token}}')).toBe('token')
  })

  it('tolerates whitespace inside the braces', () => {
    expect(unwrapVariableKey('{{ token }}')).toBe('token')
  })

  it('tolerates whitespace around the wrapper', () => {
    expect(unwrapVariableKey('  {{token}}  ')).toBe('token')
  })

  it('leaves a bare key name unchanged', () => {
    expect(unwrapVariableKey('token')).toBe('token')
  })

  it('trims a bare key name', () => {
    expect(unwrapVariableKey('  token  ')).toBe('token')
  })

  it('returns an empty string for an empty or whitespace-only input', () => {
    expect(unwrapVariableKey('')).toBe('')
    expect(unwrapVariableKey('   ')).toBe('')
  })

  it('leaves a template that is not a single whole reference alone', () => {
    expect(unwrapVariableKey('prefix-{{token}}')).toBe('prefix-{{token}}')
    expect(unwrapVariableKey('{{a}}{{b}}')).toBe('{{a}}{{b}}')
  })

  it('leaves an unbalanced wrapper alone', () => {
    expect(unwrapVariableKey('{{token')).toBe('{{token')
    expect(unwrapVariableKey('token}}')).toBe('token}}')
  })

  it('returns an empty string for an empty reference', () => {
    expect(unwrapVariableKey('{{}}')).toBe('{{}}')
  })
})

// ── buildOverrideMap (VAR-01: per-environment overrides) ─────────────────────

describe('buildOverrideMap', () => {
  const rows = [
    { key: 'user', value: 'everywhere', environment_id: null },
    { key: 'user', value: 'staging', environment_id: 'env-stg' },
    { key: 'pass', value: 'prod-pass', environment_id: 'env-prod' },
    { key: 'tenant', value: 'acme', environment_id: null },
  ]

  it("lets an environment's own override beat the all-environments one", () => {
    expect(buildOverrideMap(rows, 'env-stg')).toEqual({ user: 'staging', tenant: 'acme' })
  })

  it("drops other environments' overrides", () => {
    expect(buildOverrideMap(rows, 'env-prod')).toEqual({ user: 'everywhere', pass: 'prod-pass', tenant: 'acme' })
  })

  it('applies only all-environments overrides when no environment is selected', () => {
    expect(buildOverrideMap(rows, null)).toEqual({ user: 'everywhere', tenant: 'acme' })
  })

  it("falls through a blank environment override to the all-environments one", () => {
    expect(buildOverrideMap([
      { key: 'user', value: null, environment_id: 'env-stg' },
      { key: 'user', value: 'everywhere', environment_id: null },
    ], 'env-stg')).toEqual({ user: 'everywhere' })
  })

  it('treats rows without environment_id as all-environments overrides', () => {
    expect(buildOverrideMap([{ key: 'user', value: 'mine' }], 'env-stg')).toEqual({ user: 'mine' })
  })

  it('handles keys that collide with Object.prototype names', () => {
    expect(buildOverrideMap([{ key: 'constructor', value: 'x', environment_id: null }], null)).toEqual({ constructor: 'x' })
  })
})

describe('applicableOverrides', () => {
  it("orders the environment's own rows first and drops other environments", () => {
    const rows = [
      { id: 'a', environment_id: null },
      { id: 'b', environment_id: 'env-prod' },
      { id: 'c', environment_id: 'env-stg' },
    ]
    expect(applicableOverrides(rows, 'env-stg').map((r) => r.id)).toEqual(['c', 'a'])
  })
})

describe('usesProjectDefault', () => {
  const projectKeys = new Set(['token'])

  it('is true for an empty or missing environment value when the project defines the key', () => {
    expect(usesProjectDefault('token', null, projectKeys)).toBe(true)
    expect(usesProjectDefault('token', '', projectKeys)).toBe(true)
    expect(usesProjectDefault(' token ', undefined, projectKeys)).toBe(true)
  })

  it('is false when the environment has a value or the project does not define the key', () => {
    expect(usesProjectDefault('token', 'e', projectKeys)).toBe(false)
    expect(usesProjectDefault('token', ' ', projectKeys)).toBe(false)
    expect(usesProjectDefault('token', '0', projectKeys)).toBe(false)
    expect(usesProjectDefault('other', null, projectKeys)).toBe(false)
  })
})

describe('buildEnvironmentScope', () => {
  it('lets the project value apply when the environment value is null', () => {
    const env = buildEnvironmentScope([{ key: 'token', value: null }], [{ key: 'token', value: 'p' }])
    const project = buildVariableMap([{ key: 'token', value: 'p' }])
    expect(interpolate('{{token}}', [env, project])).toBe('p')
  })

  it('keeps an empty value when the project has no variable of that key', () => {
    expect(buildEnvironmentScope([{ key: 'token', value: '' }], [])).toEqual({ token: '' })
  })

  it('keeps the environment value over the project value', () => {
    const env = buildEnvironmentScope([{ key: 'token', value: 'e' }], [{ key: 'token', value: 'p' }])
    const project = buildVariableMap([{ key: 'token', value: 'p' }])
    expect(interpolate('{{token}}', [env, project])).toBe('e')
  })

  it('matches a project key written with surrounding spaces', () => {
    expect(buildEnvironmentScope([{ key: 'token', value: null }], [{ key: ' token ', value: 'p' }])).toEqual({})
  })
})

describe('interpolate: built-in dynamic variables', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

  it('resolves a built-in name with no scopes at all', () => {
    expect(interpolate('{{$guid}}', [])).toMatch(UUID)
    expect(interpolate('{{$timestamp}}', [])).toMatch(/^\d+$/)
    expect(interpolate('{{$randomInt}}', [])).toMatch(/^\d+$/)
    expect(interpolate('{{$randomEmail}}', [])).toMatch(/@example\.com$/)
  })

  it('gives a new value on each call and for each occurrence', () => {
    expect(interpolate('{{$guid}}', [])).not.toBe(interpolate('{{$guid}}', []))
    const [a, b] = interpolate('{{$guid}}|{{ $guid }}', []).split('|')
    expect(a).toMatch(UUID)
    expect(b).toMatch(UUID)
    expect(a).not.toBe(b)
  })

  it('leaves other keys alone, including an unknown $name', () => {
    expect(interpolate('{{host}}/{{$guid}}/{{$unknown}}', [{ host: 'h' }])).toMatch(
      /^h\/[0-9a-f-]{36}\/\{\{\$unknown}}$/,
    )
  })

  it('is not shadowed by a scope that holds the same name', () => {
    expect(interpolate('{{$guid}}', [{ $guid: '' }, { $guid: 'fixed' }])).toMatch(UUID)
  })
})
