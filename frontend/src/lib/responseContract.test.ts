import { describe, expect, it } from 'vitest'
import { buildFieldChecklist, validateDrift } from '@/lib/driftValidator'
import {
  buildResponseRoot,
  contractFieldMaxDepth,
  describeResponseShape,
  PAGINATOR_META_ID,
  rootPathPrefix,
  withBuiltinFieldLists,
  type ResponseShapeSource,
} from '@/lib/responseContract'
import { flattenResourceFieldPaths } from '@/lib/jsonPath'
import type { Field, FieldType } from '@/types/field'

function field(name: string, type: FieldType = 'string', overrides: Partial<Field> = {}): Field {
  return {
    id: `f-${name}`, fieldable_id: 'r1', fieldable_type: 'resource', name, type, required: true, nullable: false,
    default_value: null, example: null, description: null, enum_values: null, enum_labels: null, sample_value: null, alternatives: null, resource_id: null,
    created_at: '', updated_at: '', ...overrides,
  }
}

const endpoint = (overrides: Partial<ResponseShapeSource> = {}): ResponseShapeSource => ({
  resource_id: 'r1', response_shape: 'single', response_wrapped: true, ...overrides,
})

const userFields = [field('id'), field('name')]
const byId = withBuiltinFieldLists(new Map([['r1', userFields]]))

describe('buildResponseRoot', () => {
  it('is null when no Resource is linked', () => {
    expect(buildResponseRoot(endpoint({ resource_id: null }), [], [])).toBeNull()
  })

  it('puts a wrapped single Resource under data, with the extras beside it', () => {
    const root = buildResponseRoot(endpoint(), userFields, [field('token')])

    expect(root?.map((f) => [f.name, f.type, f.resource_id])).toEqual([['data', 'object', 'r1'], ['token', 'string', null]])
  })

  it('puts a wrapped list under data as an array', () => {
    const root = buildResponseRoot(endpoint({ response_shape: 'list' }), userFields, [])

    expect(root?.map((f) => [f.name, f.type, f.resource_id])).toEqual([['data', 'array', 'r1']])
  })

  it('adds the paginator links and meta, and always uses data whatever the wrapped flag says', () => {
    const root = buildResponseRoot(endpoint({ response_shape: 'paginated', response_wrapped: false }), userFields, [field('total_sales', 'number')])

    expect(root?.map((f) => f.name)).toEqual(['data', 'links', 'meta', 'total_sales'])
    expect(root?.find((f) => f.name === 'meta')?.resource_id).toBe(PAGINATOR_META_ID)
  })

  it('is the Resource itself, with the extras merged in, when it is not under data', () => {
    const root = buildResponseRoot(endpoint({ response_wrapped: false }), userFields, [field('token'), field('name', 'integer')])

    expect(root?.map((f) => [f.name, f.type])).toEqual([['id', 'string'], ['token', 'string'], ['name', 'integer']])
  })

  it('is just the Resource for a bare list, whose items the validator checks one by one', () => {
    expect(buildResponseRoot(endpoint({ response_shape: 'list', response_wrapped: false }), userFields, [field('token')])).toEqual(userFields)
  })

  it('lets an extra field not replace data, links or meta', () => {
    const root = buildResponseRoot(endpoint({ response_shape: 'paginated' }), userFields, [field('meta', 'integer'), field('extra')])

    expect(root?.map((f) => f.name)).toEqual(['data', 'links', 'meta', 'extra'])
    expect(root?.find((f) => f.name === 'meta')?.type).toBe('object')
  })
})

describe('validating against the derived root', () => {
  const user = { id: 'u1', name: 'Ada' }
  const meta = { current_page: 1, from: 1, last_page: 1, links: [{ url: null, label: '1', active: true }], path: '/users', per_page: 15, to: 1, total: 1 }
  const links = { first: '/users?page=1', last: '/users?page=1', prev: null, next: null }

  it('accepts a correct paginator response and flags a missing meta key and a wrong item', () => {
    const root = buildResponseRoot(endpoint({ response_shape: 'paginated' }), userFields, [])!

    expect(validateDrift(root, { data: [user], links, meta }, byId)).toEqual([])

    const shortMeta = Object.fromEntries(Object.entries(meta).filter(([key]) => key !== 'total'))
    const violations = validateDrift(root, { data: [{ id: 1, name: 'Ada' }], links, meta: shortMeta }, byId)
    expect(violations.map((v) => `${v.key}:${v.type}`)).toEqual(['data[0].id:type_mismatch', 'meta.total:missing_required'])
  })

  it('flags a bare resource where a wrapped one is documented', () => {
    const root = buildResponseRoot(endpoint(), userFields, [])!

    expect(validateDrift(root, user, byId).map((v) => `${v.key}:${v.type}`)).toEqual(['data:missing_required'])
    expect(validateDrift(root, { data: user }, byId)).toEqual([])
  })

  it('validates each item of a bare list and an unwrapped single the way a Resource root always did', () => {
    const list = buildResponseRoot(endpoint({ response_shape: 'list', response_wrapped: false }), userFields, [])!
    const single = buildResponseRoot(endpoint({ response_wrapped: false }), userFields, [field('token')])!

    expect(validateDrift(list, [user, user], byId)).toEqual([])
    expect(validateDrift(single, { ...user, token: 't' }, byId)).toEqual([])
    expect(validateDrift(single, user, byId).map((v) => v.key)).toEqual(['token'])
  })

  it('lists extractable paths through data, including the paginator meta', () => {
    const root = buildResponseRoot(endpoint({ response_shape: 'paginated' }), userFields, [field('cashier_total_sales', 'number')])!
    const paths = flattenResourceFieldPaths(root, byId).map((p) => p.path)

    expect(paths).toContain('data.0.id')
    expect(paths).toContain('meta.total')
    expect(paths).toContain('cashier_total_sales')
  })
})

describe('a bare list', () => {
  const list = endpoint({ response_shape: 'list', response_wrapped: false })
  const root = buildResponseRoot(list, userFields, [])!

  it('is checked item by item in the checklist too, not read as an object with no fields', () => {
    const checklist = buildFieldChecklist(root, [{ id: 'u1', name: 'Ada' }], byId)

    expect(checklist.map((entry) => `${entry.key}:${entry.status}`)).toEqual(['(root)[0].id:present_valid', '(root)[0].name:present_valid'])
  })

  it('suggests paths into its first item', () => {
    expect(rootPathPrefix(list)).toBe('0')
    expect(flattenResourceFieldPaths(root, byId, 200, rootPathPrefix(list)).map((p) => p.path)).toEqual(['0.id', '0.name'])
    expect(rootPathPrefix(endpoint())).toBe('')
  })
})

describe('describeResponseShape and contractFieldMaxDepth', () => {
  it.each([
    [{ response_shape: 'single', response_wrapped: true }, 'Single object under data', 3],
    [{ response_shape: 'single', response_wrapped: false }, 'Single object, not under data', 2],
    [{ response_shape: 'list', response_wrapped: true }, 'List under data', 3],
    [{ response_shape: 'list', response_wrapped: false }, 'List, not under data', 2],
    [{ response_shape: 'paginated', response_wrapped: false }, 'Paginated list under data', 3],
  ] as const)('%o', (shape, label, depth) => {
    expect(describeResponseShape({ resource_id: 'r1', ...shape })).toBe(label)
    expect(contractFieldMaxDepth({ resource_id: 'r1', ...shape })).toBe(depth)
  })
})
