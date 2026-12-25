import { describe, expect, it } from 'vitest'
import { validateDrift, buildFieldChecklist } from './driftValidator'
import type { Field, FieldAlternative, FieldShape } from '@/types/field'

function field(overrides: Partial<Field> & { name: string; type: Field['type'] }): Field {
  return {
    id: `field-${overrides.name}`,
    fieldable_id: 'resource-1',
    fieldable_type: 'resource',
    required: true,
    nullable: false,
    default_value: null,
    example: null,
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('validateDrift', () => {
  // ── Non-object bodies ────────────────────────────────────────────────────────

  // A body that isn't a JSON object can't be checked against a field list at all.
  // Reporting [] made that indistinguishable from "fully valid", so a schema assertion
  // passed on a root array or an HTML error page without inspecting a single field.

  it('reports not_an_object for a null body', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], null)).toEqual([
      { key: '(root)', type: 'not_an_object', expected: 'object', actual: 'null' },
    ])
  })

  it('reports not_an_object for a primitive body', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], 'raw string')).toEqual([
      { key: '(root)', type: 'not_an_object', expected: 'object', actual: 'string' },
    ])
  })

  it('reports not_an_object when the response had no parseable JSON body', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], undefined)).toEqual([
      { key: '(root)', type: 'not_an_object', expected: 'object', actual: 'no JSON body' },
    ])
  })

  // ── Array-rooted contracts (audit F-O1) ──────────────────────────────────────
  // `GET /users` returning `[{...},{...}]` is the single most common list-endpoint
  // shape — it must be validated element-wise, not flagged just for being an array.

  it('returns no violations for a root array whose every element matches the schema', () => {
    const fields = [field({ name: 'id', type: 'string' })]
    expect(validateDrift(fields, [{ id: '1' }, { id: '2' }])).toEqual([])
  })

  it('returns no violations for an empty root array', () => {
    expect(validateDrift([field({ name: 'id', type: 'string' })], [])).toEqual([])
  })

  it('reports a bracket-indexed violation for a root array element that mismatches the schema', () => {
    const fields = [field({ name: 'id', type: 'string' })]
    const violations = validateDrift(fields, [{ id: '1' }, { id: 42 }])
    expect(violations).toEqual([
      { key: '(root)[1].id', type: 'type_mismatch', expected: 'string', actual: 'number' },
    ])
  })

  it('reports type_mismatch for a non-object element inside a root array', () => {
    const fields = [field({ name: 'id', type: 'string' })]
    const violations = validateDrift(fields, ['not-an-object'])
    expect(violations).toEqual([
      { key: '(root)[0]', type: 'type_mismatch', expected: 'object', actual: 'string' },
    ])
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

describe('buildFieldChecklist', () => {
  it('marks a present, schema-matching field as present_valid', () => {
    const entries = buildFieldChecklist([field({ name: 'id', type: 'string' })], { id: 'abc' })
    expect(entries).toEqual([{ key: 'id', type: 'string', required: true, status: 'present_valid' }])
  })

  it('marks an absent required field as missing_required', () => {
    const entries = buildFieldChecklist([field({ name: 'id', type: 'string' })], {})
    expect(entries).toEqual([{ key: 'id', type: 'string', required: true, status: 'missing_required' }])
  })

  it('marks an absent optional field as missing_optional, not a violation-shaped status', () => {
    const entries = buildFieldChecklist(
      [field({ name: 'nickname', type: 'string', required: false })],
      {},
    )
    expect(entries).toEqual([
      { key: 'nickname', type: 'string', required: false, status: 'missing_optional' },
    ])
  })

  it('marks a present field with a type mismatch as present_invalid', () => {
    const entries = buildFieldChecklist([field({ name: 'id', type: 'string' })], { id: 42 })
    expect(entries[0]).toMatchObject({ status: 'present_invalid' })
  })

  it('marks a non-nullable field set to null as present_invalid', () => {
    const entries = buildFieldChecklist(
      [field({ name: 'name', type: 'string', nullable: false })],
      { name: null },
    )
    expect(entries[0]).toMatchObject({ status: 'present_invalid' })
  })

  it('marks a nullable field set to null as present_valid', () => {
    const entries = buildFieldChecklist(
      [field({ name: 'name', type: 'string', nullable: true })],
      { name: null },
    )
    expect(entries[0]).toMatchObject({ status: 'present_valid' })
  })

  it('marks an enum value outside the declared set as present_invalid', () => {
    const entries = buildFieldChecklist(
      [field({ name: 'role', type: 'enum', enum_values: ['admin', 'user'] })],
      { role: 'superuser' },
    )
    expect(entries[0]).toMatchObject({ status: 'present_invalid' })
  })

  it('returns one entry per field, preserving declaration order, for a non-object body', () => {
    const entries = buildFieldChecklist(
      [
        field({ name: 'id', type: 'string' }),
        field({ name: 'nickname', type: 'string', required: false }),
      ],
      null,
    )
    expect(entries.map((e) => e.status)).toEqual(['missing_required', 'missing_optional'])
  })

  it('returns an empty array for an empty field list', () => {
    expect(buildFieldChecklist([], { id: 'abc' })).toEqual([])
  })
})

describe('nested resource recursion (Field.resource_id)', () => {
  const roleFields: Field[] = [
    field({ name: 'id', type: 'string' }),
    field({ name: 'name', type: 'string' }),
  ]
  const userFields: Field[] = [
    field({ name: 'id', type: 'string' }),
    field({ name: 'role', type: 'object', resource_id: 'role-resource' }),
  ]
  const permissionFields: Field[] = [field({ name: 'action', type: 'string' })]
  const loginFields: Field[] = [
    field({ name: 'token', type: 'string' }),
    field({ name: 'user', type: 'object', resource_id: 'user-resource' }),
    field({ name: 'permissions', type: 'array', resource_id: 'permission-resource' }),
  ]

  const fieldsByResourceId = new Map<string, Field[]>([
    ['user-resource', userFields],
    ['role-resource', roleFields],
    ['permission-resource', permissionFields],
  ])

  describe('validateDrift', () => {
    it('recurses through multiple nesting levels and reports no violations for a fully-matching body', () => {
      const body = {
        token: 'abc',
        user: { id: 'u1', role: { id: 'r1', name: 'admin' } },
        permissions: [{ action: 'read' }, { action: 'write' }],
      }
      expect(validateDrift(loginFields, body, fieldsByResourceId)).toEqual([])
    })

    it('prefixes a violation nested inside an object field with the dotted parent path', () => {
      const body = { token: 'abc', user: { id: 'u1', role: { id: 'r1' } }, permissions: [] }
      const violations = validateDrift(loginFields, body, fieldsByResourceId)
      expect(violations).toEqual([{ key: 'user.role.name', type: 'missing_required' }])
    })

    it('prefixes a violation inside an array-of-resource item with a bracketed index', () => {
      const body = {
        token: 'abc',
        user: { id: 'u1', role: { id: 'r1', name: 'admin' } },
        permissions: [{ action: 'read' }, { action: 42 }],
      }
      const violations = validateDrift(loginFields, body, fieldsByResourceId)
      expect(violations).toEqual([
        { key: 'permissions[1].action', type: 'type_mismatch', expected: 'string', actual: 'number' },
      ])
    })

    it('reports a type_mismatch for a non-object item inside an array-of-resource field', () => {
      const body = {
        token: 'abc',
        user: { id: 'u1', role: { id: 'r1', name: 'admin' } },
        permissions: ['not-an-object'],
      }
      const violations = validateDrift(loginFields, body, fieldsByResourceId)
      expect(violations).toEqual([
        { key: 'permissions[0]', type: 'type_mismatch', expected: 'object', actual: 'string' },
      ])
    })

    it('does not recurse (and reports no extra violations) when the nested resource is not yet in fieldsByResourceId', () => {
      const body = { token: 'abc', user: { id: 'u1' }, permissions: [] }
      // Only the root map — 'user-resource'/'role-resource'/'permission-resource' fields not loaded yet.
      expect(validateDrift(loginFields, body, new Map())).toEqual([])
    })

    it('does not recurse at all when fieldsByResourceId is omitted (backward compatible with the pre-nesting call shape)', () => {
      const body = { token: 'abc', user: { id: 'u1' }, permissions: [] }
      expect(validateDrift(loginFields, body)).toEqual([])
    })

    it('does not recurse into a null nested-object value beyond the nullable check', () => {
      const nullableLogin = [
        field({ name: 'user', type: 'object', nullable: true, resource_id: 'user-resource' }),
      ]
      expect(validateDrift(nullableLogin, { user: null }, fieldsByResourceId)).toEqual([])
    })
  })

  describe('buildFieldChecklist', () => {
    it('appends nested object entries after the parent field entry, using dotted keys', () => {
      const body = { token: 'abc', user: { id: 'u1', role: { id: 'r1', name: 'admin' } }, permissions: [] }
      const entries = buildFieldChecklist(loginFields, body, fieldsByResourceId)
      expect(entries.map((e) => e.key)).toEqual([
        'token',
        'user',
        'user.id',
        'user.role',
        'user.role.id',
        'user.role.name',
        'permissions',
      ])
    })

    it('appends one set of nested entries per array-of-resource item, bracket-indexed', () => {
      const body = {
        token: 'abc',
        user: { id: 'u1', role: { id: 'r1', name: 'admin' } },
        permissions: [{ action: 'read' }, { action: 'write' }],
      }
      const entries = buildFieldChecklist(loginFields, body, fieldsByResourceId)
      const permissionKeys = entries.map((e) => e.key).filter((k) => k.startsWith('permissions['))
      expect(permissionKeys).toEqual(['permissions[0].action', 'permissions[1].action'])
    })

    it('marks a nested field present_invalid without breaking the flat entry list shape', () => {
      const body = { token: 'abc', user: { id: 'u1', role: { id: 'r1', name: 42 } }, permissions: [] }
      const entries = buildFieldChecklist(loginFields, body, fieldsByResourceId)
      const nameEntry = entries.find((e) => e.key === 'user.role.name')
      expect(nameEntry).toMatchObject({ status: 'present_invalid' })
    })
  })
})

describe('enum values that are not text', () => {
  const status = field({ name: 'status', type: 'enum', enum_values: ['1', '2', '3'] })
  const flag = field({ name: 'flag', type: 'enum', enum_values: ['true'] })

  it('passes a number or boolean the list holds as text', () => {
    expect(validateDrift([status, flag], { status: 2, flag: true })).toEqual([])
    expect(buildFieldChecklist([status], { status: 2 })[0].status).toBe('present_valid')
    expect(validateDrift([field({ name: 'rate', type: 'enum', enum_values: ['1.0', '2.5'] })], { rate: 1 })).toEqual([])
  })

  it('reports a number or boolean outside the list as an unknown value', () => {
    expect(validateDrift([status, flag], { status: 9, flag: false })).toEqual([
      { key: 'status', type: 'enum_breach', expected: '1 | 2 | 3', actual: '9' },
      { key: 'flag', type: 'enum_breach', expected: 'true', actual: 'false' },
    ])
    expect(buildFieldChecklist([status], { status: 9 })[0].status).toBe('present_invalid')
  })

  it('still reports a number where the enum holds words', () => {
    const words = field({ name: 'state', type: 'enum', enum_values: ['paid', 'void'] })
    expect(validateDrift([words], { state: 1 })).toEqual([
      { key: 'state', type: 'type_mismatch', expected: 'enum', actual: 'number' },
    ])
  })

  it('does not read padded or hex text as a number', () => {
    const code = field({ name: 'code', type: 'enum', enum_values: ['001', '0x2', ' 3'] })
    for (const value of [1, 2, 3]) {
      expect(validateDrift([code], { code: value })).toEqual([
        { key: 'code', type: 'type_mismatch', expected: 'enum', actual: 'number' },
      ])
    }
  })
})

// CONTRACT-EITHER-SHAPE: a documented `oneOf`/`anyOf` accepts every shape it lists.
describe('fields with alternative shapes', () => {
  function shape(overrides: Partial<FieldAlternative>): FieldAlternative {
    return { type: 'string', nullable: false, enum_values: null, fields: null, ...overrides }
  }
  function child(name: string, overrides: Partial<FieldShape> & { required?: boolean; alternatives?: FieldShape[] } = {}) {
    return { name, required: true, type: 'string' as const, nullable: false, enum_values: null, fields: null, ...overrides }
  }

  const cardFields = [field({ name: 'brand', type: 'string' }), field({ name: 'last4', type: 'string' })]
  const nested = new Map([['card', cardFields]])
  const wallet = shape({ type: 'object', fields: [child('wallet_id'), child('balance', { type: 'number', alternatives: [shape({})] })] })
  const method = field({ name: 'method', type: 'object', resource_id: 'card', alternatives: [wallet] })

  it('accepts either object shape', () => {
    expect(validateDrift([method], { method: { brand: 'visa', last4: '4242' } }, nested)).toEqual([])
    expect(validateDrift([method], { method: { wallet_id: 'w1', balance: 12.5 } }, nested)).toEqual([])
    expect(validateDrift([method], { method: { wallet_id: 'w1', balance: '12.50' } }, nested)).toEqual([])
  })

  it('still reports an object that has neither shape, against the first one', () => {
    expect(validateDrift([method], { method: { wallet_id: 7, balance: 1 } }, nested)).toEqual([
      { key: 'method.brand', type: 'missing_required' },
      { key: 'method.last4', type: 'missing_required' },
    ])
    expect(validateDrift([method], { method: { wallet_id: 'w1' } }, nested)).toHaveLength(2)
    expect(validateDrift([method], { method: 'card' }, nested)).toEqual([
      { key: 'method', type: 'type_mismatch', expected: 'object', actual: 'string' },
    ])
    expect(validateDrift([method], { method: null }, nested)).toEqual([
      { key: 'method', type: 'nullable_violation', expected: 'non-null', actual: 'null' },
    ])
  })

  it('accepts "integer or string", an alternative allowed value and a nullable alternative, and nothing else', () => {
    const code = field({ name: 'code', type: 'integer', alternatives: [shape({ type: 'enum', enum_values: ['unlimited'] })] })
    expect(validateDrift([code], { code: 1 })).toEqual([])
    expect(validateDrift([code], { code: 'unlimited' })).toEqual([])
    expect(validateDrift([code], { code: 'other' })).toEqual([
      { key: 'code', type: 'type_mismatch', expected: 'integer', actual: 'string' },
    ])
    expect(validateDrift([code], { code: null })).toHaveLength(1)
    expect(validateDrift([{ ...code, alternatives: [shape({ nullable: true })] }], { code: null })).toEqual([])
  })

  it('checks the items of a list shape whose items are not objects with fields', () => {
    const list = (...items: FieldShape[]) => shape({ type: 'array', item_shapes: items })
    const cards = field({ name: 'cards', type: 'array', resource_id: 'card', alternatives: [list(shape({}))] })
    expect(validateDrift([cards], { cards: ['visa', 'amex'] }, nested)).toEqual([])
    expect(validateDrift([cards], { cards: [{ brand: 7, last4: '4242' }] }, nested)).toEqual([
      { key: 'cards[0].brand', type: 'type_mismatch', expected: 'string', actual: 'number' },
    ])
    expect(validateDrift([cards], { cards: ['visa', 7] }, nested)).not.toEqual([])

    const code = field({ name: 'code', type: 'string', alternatives: [list(shape({ type: 'integer' }), shape({ type: 'array' }))] })
    expect(validateDrift([code], { code: [1, ['x']] })).toEqual([])
    expect(validateDrift([code], { code: [1, 'x'] })).toHaveLength(1)
    // The document leaves these items untyped, so any list is what it describes.
    expect(validateDrift([{ ...code, alternatives: [shape({ type: 'array' })] }], { code: [1, 'x'] })).toEqual([])
  })

  it('checks every item of a mixed list on its own', () => {
    const methods = field({ name: 'methods', type: 'array', resource_id: 'card', alternatives: [{ ...wallet, items: true }] })
    const card = { brand: 'visa', last4: '4242' }
    const walletItem = { wallet_id: 'w1', balance: 1 }
    expect(validateDrift([methods], { methods: [card, walletItem] }, nested)).toEqual([])
    expect(validateDrift([methods], { methods: [walletItem, { brand: 'visa' }] }, nested)).toEqual([
      { key: 'methods[1].last4', type: 'missing_required' },
    ])
    expect(validateDrift([methods], { methods: walletItem }, nested)).toEqual([
      { key: 'methods', type: 'type_mismatch', expected: 'array', actual: 'object' },
    ])
    expect(buildFieldChecklist([methods], { methods: [card, walletItem] }, nested).map((entry) => [entry.key, entry.status])).toEqual([
      ['methods', 'present_valid'], ['methods[0].brand', 'present_valid'], ['methods[0].last4', 'present_valid'],
    ])
  })

  it('lists a value with another shape as valid in the checklist, without the first shape\'s fields', () => {
    expect(buildFieldChecklist([method], { method: { wallet_id: 'w1', balance: 1 } }, nested)).toEqual([
      { key: 'method', type: 'object', required: true, status: 'present_valid' },
    ])
    expect(buildFieldChecklist([method], { method: { brand: 'visa', last4: '4242' } }, nested)).toHaveLength(3)
    expect(buildFieldChecklist([method], { method: {} }, nested).map((entry) => entry.status)).toEqual([
      'present_valid', 'missing_required', 'missing_required',
    ])
  })
})
