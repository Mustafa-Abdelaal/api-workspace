import { describe, expect, it } from 'vitest'
import { resolveJsonPath } from './jsonPath'

describe('resolveJsonPath', () => {
  // ── Happy paths ──────────────────────────────────────────────────────────────

  it('resolves a top-level string key', () => {
    expect(resolveJsonPath({ token: 'abc' }, 'token')).toBe('abc')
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
})
