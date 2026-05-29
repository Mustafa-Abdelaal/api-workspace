import { describe, expect, it } from 'vitest'
import { validateDrift } from './driftValidator'
import type { Field } from '@/types/field'

function field(overrides: Partial<Field> & { name: string; type: Field['type'] }): Field {
  return {
    id: `field-${overrides.name}`,
    fieldable_id: 'resource-1',
    fieldable_type: 'resource',
    required: true,
    nullable: false,
    default_value: null,
    example: null,
    enum_values: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('validateDrift', () => {
  // ── Non-object bodies ────────────────────────────────────────────────────────

  it('returns empty array for null body', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], null)).toEqual([])
  })

  it('returns empty array for array body', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], [{ id: '1' }])).toEqual([])
  })

  it('returns empty array for primitive body', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], 'raw string')).toEqual([])
  })

  // ── Clean pass ───────────────────────────────────────────────────────────────

  it('returns no violations when all fields match the schema', () => {
    const fields = [
      field({ name: 'id', type: 'string' }),
      field({ name: 'score', type: 'number', required: false }),
    ]
    expect(validateDrift(fields, { id: 'abc', score: 3.14 })).toEqual([])
  })

  it('returns no violations when an optional field is absent', () => {
    const fields = [field({ name: 'id', type: 'string', required: false })]
    expect(validateDrift(fields, {})).toEqual([])
  })

  // ── missing_required ─────────────────────────────────────────────────────────

  it('reports missing_required when a required field is absent', () => {
    const violations = validateDrift([field({ name: 'id', type: 'string' })], {})
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ key: 'id', type: 'missing_required' })
  })

  it('does not report missing_required for optional absent fields', () => {
    const violations = validateDrift([field({ name: 'meta', type: 'object', required: false })], {})
    expect(violations).toEqual([])
  })

  // ── nullable_violation ───────────────────────────────────────────────────────

  it('reports nullable_violation when a non-nullable field is null', () => {
    const violations = validateDrift([field({ name: 'name', type: 'string', nullable: false })], {
      name: null,
    })
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({
      key: 'name',
      type: 'nullable_violation',
      expected: 'non-null',
      actual: 'null',
    })
  })

  it('allows null for a nullable field', () => {
    const violations = validateDrift([field({ name: 'name', type: 'string', nullable: true })], {
      name: null,
    })
    expect(violations).toEqual([])
  })

  // ── type_mismatch ────────────────────────────────────────────────────────────

  it('reports type_mismatch when string field receives a number', () => {
    const violations = validateDrift([field({ name: 'id', type: 'string' })], { id: 42 })
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ key: 'id', type: 'type_mismatch', expected: 'string', actual: 'number' })
  })

  it('reports type_mismatch when boolean field receives a string', () => {
    const violations = validateDrift([field({ name: 'active', type: 'boolean' })], {
      active: 'true',
    })
    expect(violations[0]).toMatchObject({ type: 'type_mismatch', expected: 'boolean', actual: 'string' })
  })

  it('reports type_mismatch when integer field receives a float', () => {
    const violations = validateDrift([field({ name: 'count', type: 'integer' })], { count: 1.5 })
    expect(violations[0]).toMatchObject({ type: 'type_mismatch', expected: 'integer', actual: 'number' })
  })

  it('accepts an integer value for an integer field', () => {
    expect(validateDrift([field({ name: 'count', type: 'integer' })], { count: 5 })).toEqual([])
  })

  it('reports type_mismatch when array field receives an object', () => {
    const violations = validateDrift([field({ name: 'tags', type: 'array' })], { tags: {} })
    expect(violations[0]).toMatchObject({ type: 'type_mismatch', expected: 'array', actual: 'object' })
  })

  it('reports type_mismatch when object field receives an array', () => {
    const violations = validateDrift([field({ name: 'meta', type: 'object' })], { meta: [] })
    expect(violations[0]).toMatchObject({ type: 'type_mismatch', expected: 'object', actual: 'array' })
  })

  // ── enum_breach ───────────────────────────────────────────────────────────────

  it('reports enum_breach when value is outside declared enum values', () => {
    const violations = validateDrift(
      [field({ name: 'role', type: 'enum', enum_values: ['admin', 'user'] })],
      { role: 'superuser' },
    )
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({
      key: 'role',
      type: 'enum_breach',
      expected: 'admin | user',
      actual: 'superuser',
    })
  })

  it('passes when value is within declared enum values', () => {
    const violations = validateDrift(
      [field({ name: 'role', type: 'enum', enum_values: ['admin', 'user'] })],
      { role: 'admin' },
    )
    expect(violations).toEqual([])
  })

  it('skips enum check when enum_values is null', () => {
    const violations = validateDrift(
      [field({ name: 'role', type: 'enum', enum_values: null })],
      { role: 'anything' },
    )
    expect(violations).toEqual([])
  })

  it('skips enum check when enum_values is empty', () => {
    const violations = validateDrift(
      [field({ name: 'role', type: 'enum', enum_values: [] })],
      { role: 'anything' },
    )
    expect(violations).toEqual([])
  })

  // ── Multiple violations in one response ──────────────────────────────────────

  it('collects multiple violations across different fields', () => {
    const fields = [
      field({ name: 'id', type: 'string' }),
      field({ name: 'score', type: 'number' }),
      field({ name: 'status', type: 'enum', enum_values: ['active', 'inactive'] }),
    ]
    const body = { id: 99, score: 'high', status: 'deleted' }
    const violations = validateDrift(fields, body)
    expect(violations).toHaveLength(3)
    expect(violations.map((v) => v.type)).toEqual([
      'type_mismatch',
      'type_mismatch',
      'enum_breach',
    ])
  })

  // ── Nullable skips type check ─────────────────────────────────────────────────

  it('skips type and enum checks for a null value on a nullable field', () => {
    const violations = validateDrift(
      [field({ name: 'role', type: 'enum', nullable: true, enum_values: ['admin', 'user'] })],
      { role: null },
    )
    expect(violations).toEqual([])
  })
})
