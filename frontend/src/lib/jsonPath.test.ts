import { describe, expect, it } from 'vitest'
import { flattenJsonPaths, flattenResourceFieldPaths, pickTokenPath, resolveJsonPath } from './jsonPath'
import type { Field } from '@/types/field'

describe('resolveJsonPath', () => {
  // ── Happy paths ──────────────────────────────────────────────────────────────

  it('resolves a top-level string key', () => {
    expect(resolveJsonPath({ token: 'abc' }, 'token')).toBe('abc')
  })

  // ── Alternate path spellings ─────────────────────────────────────────────────
  // The Extractions "Extract token from response" template writes `$.token`, and the
  // response tree's "Copy JSON path" copies `data.items[0].id` — both must resolve.

  it('accepts a leading `$.` root marker', () => {
    expect(resolveJsonPath({ token: 'abc' }, '$.token')).toBe('abc')
    expect(resolveJsonPath({ data: { token: 'abc' } }, '$.data.token')).toBe('abc')
  })

  it('accepts bracket array indices as copied from the response tree', () => {
    expect(resolveJsonPath({ data: { items: [{ id: 'i0' }, { id: 'i1' }] } }, 'data.items[1].id')).toBe('i1')
    expect(resolveJsonPath({ tags: ['a', 'b'] }, 'tags[0]')).toBe('a')
    expect(resolveJsonPath([{ id: 'root' }], '[0].id')).toBe('root')
    expect(resolveJsonPath({ items: [['x', 'y']] }, '$.items[0][1]')).toBe('y')
  })

  it('leaves keys that merely start with `$` untouched', () => {
    expect(resolveJsonPath({ $ref: 'x' }, '$ref')).toBe('x')
  })

  it('still returns null when a `$.` path lands on an object', () => {
    expect(resolveJsonPath({ data: { a: 1 } }, '$.data')).toBeNull()
  })

  it('returns null for a bare `$` (the root is never a primitive leaf here)', () => {
    expect(resolveJsonPath({ token: 'abc' }, '$')).toBeNull()
  })

  it('resolves a top-level numeric key (coerces to string)', () => {
    expect(resolveJsonPath({ count: 42 }, 'count')).toBe('42')
  })

  it('resolves a top-level boolean key (coerces to string)', () => {
    expect(resolveJsonPath({ active: true }, 'active')).toBe('true')
  })

  it('resolves a nested path two levels deep', () => {
    expect(resolveJsonPath({ data: { token: 'secret' } }, 'data.token')).toBe('secret')
  })

  it('resolves a nested path three levels deep', () => {
    expect(resolveJsonPath({ a: { b: { c: 'deep' } } }, 'a.b.c')).toBe('deep')
  })

  it('resolves an array element by numeric index', () => {
    expect(resolveJsonPath({ items: ['x', 'y', 'z'] }, 'items.1')).toBe('y')
  })

  it('resolves a nested key inside an array element', () => {
    expect(resolveJsonPath({ users: [{ id: 'u1' }] }, 'users.0.id')).toBe('u1')
  })

  // ── Missing / non-resolving paths ────────────────────────────────────────────

  it('returns null when the top-level key does not exist', () => {
    expect(resolveJsonPath({ a: 1 }, 'b')).toBeNull()
  })

  it('returns null when an intermediate segment does not exist', () => {
    expect(resolveJsonPath({ a: {} }, 'a.b.c')).toBeNull()
  })

  it('returns null when a non-numeric segment is used on an array', () => {
    expect(resolveJsonPath({ items: ['x'] }, 'items.key')).toBeNull()
  })

  it('returns null when the array index is out of bounds', () => {
    expect(resolveJsonPath({ items: ['x'] }, 'items.5')).toBeNull()
  })

  it('returns null when the resolved value is null', () => {
    expect(resolveJsonPath({ token: null }, 'token')).toBeNull()
  })

  it('returns null when the resolved value is undefined', () => {
    expect(resolveJsonPath({ a: undefined }, 'a')).toBeNull()
  })

  // ── Edge cases ───────────────────────────────────────────────────────────────

  it('returns null for an empty path string', () => {
    expect(resolveJsonPath({ a: 1 }, '')).toBeNull()
  })

  it('returns null for a whitespace-only path string', () => {
    expect(resolveJsonPath({ a: 1 }, '   ')).toBeNull()
  })

  it('returns null when the root is a string, not an object', () => {
    expect(resolveJsonPath('hello', 'length')).toBeNull()
  })

  it('returns null when the root is a number', () => {
    expect(resolveJsonPath(42, 'toString')).toBeNull()
  })

  it('returns null when the root is null', () => {
    expect(resolveJsonPath(null, 'a')).toBeNull()
  })

  it('returns null when the root is undefined', () => {
    expect(resolveJsonPath(undefined, 'a')).toBeNull()
  })

  it('trims leading and trailing whitespace from the path', () => {
    expect(resolveJsonPath({ token: 'abc' }, '  token  ')).toBe('abc')
  })

  // ── Non-primitive leaves (audit F-V5) ────────────────────────────────────────
  // `String(value)` used to be returned unconditionally, so these produced the
  // literal "[object Object]" / "a,b" — a truthy result that passed every
  // caller's "not found in response" guard and got saved as a variable value.

  it('returns null when the path lands on an object', () => {
    expect(resolveJsonPath({ data: { token: 'abc' } }, 'data')).toBeNull()
  })

  it('returns null when the path lands on an empty object', () => {
    expect(resolveJsonPath({ data: {} }, 'data')).toBeNull()
  })

  it('returns null when the path lands on an array', () => {
    expect(resolveJsonPath({ items: ['a', 'b'] }, 'items')).toBeNull()
  })

  it('returns null when the path lands on an array of objects', () => {
    expect(resolveJsonPath({ users: [{ id: 'u1' }] }, 'users')).toBeNull()
  })

  it('still resolves a primitive one level below a non-primitive leaf', () => {
    expect(resolveJsonPath({ data: { token: 'abc' } }, 'data.token')).toBe('abc')
  })
})

describe('flattenJsonPaths', () => {
  it('flattens a top-level object into leaf paths', () => {
    expect(flattenJsonPaths({ token: 'abc', count: 1 })).toEqual([
      { path: 'token', value: 'abc' },
      { path: 'count', value: '1' },
    ])
  })

  it('flattens nested objects into dot-notation paths', () => {
    expect(flattenJsonPaths({ data: { token: 'secret', user: { id: 'u1' } } })).toEqual([
      { path: 'data.token', value: 'secret' },
      { path: 'data.user.id', value: 'u1' },
    ])
  })

  it('addresses array elements by numeric index', () => {
    expect(flattenJsonPaths({ items: ['x', 'y'] })).toEqual([
      { path: 'items.0', value: 'x' },
      { path: 'items.1', value: 'y' },
    ])
  })

  it('flattens objects nested inside arrays', () => {
    expect(flattenJsonPaths({ users: [{ id: 'u1' }] })).toEqual([{ path: 'users.0.id', value: 'u1' }])
  })

  it('coerces boolean and null leaves, skipping null/undefined values', () => {
    expect(flattenJsonPaths({ active: true, missing: null })).toEqual([{ path: 'active', value: 'true' }])
  })

  it('returns an empty array for an empty object', () => {
    expect(flattenJsonPaths({})).toEqual([])
  })

  it('returns an empty array for a primitive root with no path to assign', () => {
    expect(flattenJsonPaths('hello')).toEqual([])
    expect(flattenJsonPaths(42)).toEqual([])
    expect(flattenJsonPaths(null)).toEqual([])
  })

  it('caps output at maxPaths', () => {
    const wide: Record<string, number> = {}
    for (let i = 0; i < 10; i++) wide[`key${i}`] = i
    expect(flattenJsonPaths(wide, 3)).toHaveLength(3)
  })
})

describe('flattenResourceFieldPaths', () => {
  function field(overrides: Partial<Field> & Pick<Field, 'name' | 'type'>): Field {
    return {
      id: `f-${overrides.name}`,
      fieldable_id: 'r-root',
      fieldable_type: 'resource',
      required: true,
      nullable: false,
      default_value: null,
      example: null,
      description: null,
      enum_values: null,
      enum_labels: null, sample_value: null, alternatives: null,
      resource_id: null,
      created_at: '2026-01-01T00:00:00.000000Z',
      updated_at: '2026-01-01T00:00:00.000000Z',
      ...overrides,
    }
  }

  it('lists primitive fields as top-level paths with their type', () => {
    const fields = [field({ name: 'token', type: 'string' }), field({ name: 'expires_in', type: 'integer' })]
    expect(flattenResourceFieldPaths(fields, new Map())).toEqual([
      { path: 'token', type: 'string' },
      { path: 'expires_in', type: 'integer' },
    ])
  })

  it('recurses into a nested object resource and into the first item of an array resource', () => {
    const fields = [
      field({ name: 'user', type: 'object', resource_id: 'r-user' }),
      field({ name: 'roles', type: 'array', resource_id: 'r-role' }),
    ]
    const nested = new Map([
      ['r-user', [field({ name: 'email', type: 'string' })]],
      ['r-role', [field({ name: 'slug', type: 'enum' })]],
    ])
    expect(flattenResourceFieldPaths(fields, nested)).toEqual([
      { path: 'user.email', type: 'string' },
      { path: 'roles.0.slug', type: 'enum' },
    ])
  })

  it('skips object/array fields whose nested resource is unknown or absent', () => {
    const fields = [
      field({ name: 'meta', type: 'object' }),
      field({ name: 'tags', type: 'array' }),
      field({ name: 'owner', type: 'object', resource_id: 'r-not-loaded' }),
    ]
    expect(flattenResourceFieldPaths(fields, new Map())).toEqual([])
  })

  it('stops walking a self-referencing resource instead of looping', () => {
    const node = [field({ name: 'id', type: 'string' }), field({ name: 'parent', type: 'object', resource_id: 'r-node' })]
    const paths = flattenResourceFieldPaths(node, new Map([['r-node', node]]))
    expect(paths).toEqual([
      { path: 'id', type: 'string' },
      { path: 'parent.id', type: 'string' },
    ])
  })

  it('caps the list at maxPaths', () => {
    const fields = Array.from({ length: 10 }, (_, i) => field({ name: `f${i}`, type: 'string' }))
    expect(flattenResourceFieldPaths(fields, new Map(), 3)).toHaveLength(3)
  })
})

describe('pickTokenPath', () => {
  it('picks data.token over data.user.id', () => {
    expect(pickTokenPath(['data.token', 'data.user.id'])).toBe('data.token')
  })

  it('picks data.access_token over data.user.id', () => {
    expect(pickTokenPath(['data.access_token', 'data.user.id'])).toBe('data.access_token')
  })

  it('picks the shallowest path when multiple match (token vs data.token)', () => {
    expect(pickTokenPath(['data.user.token', 'token'])).toBe('token')
  })

  it('picks the earlier name in the priority list on equal depth (data.jwt vs data.access_token)', () => {
    expect(pickTokenPath(['data.jwt', 'data.access_token'])).toBe('data.access_token')
  })

  it('is case-insensitive and returns the original path casing', () => {
    expect(pickTokenPath(['Data.Token'])).toBe('Data.Token')
  })

  it('returns null when no token-like key is present', () => {
    expect(pickTokenPath(['data.cacheKey', 'items.0.id'])).toBeNull()
  })

  it('returns null for an empty array', () => {
    expect(pickTokenPath([])).toBeNull()
  })
})
