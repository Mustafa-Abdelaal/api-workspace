import type { Field, FieldAlternative, FieldShape } from '@/types/field'
import type { DriftViolation, FieldChecklistEntry } from '@/types/drift'

function jsTypeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

/** A number as JSON writes one: `001`, ` 1` and `0x1` are text, not the number 1. */
const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/

/** An import stores every enum value as text (`1,2,3`, `true`), so a number or boolean response value
 * is of the right type when the list holds it, or holds only values of its kind (then it's an unknown value). */
function isNonStringEnumValue(values: string[], value: unknown): boolean {
  if (typeof value === 'number') {
    return enumIncludes(values, value) || (values.length > 0 && values.every((v) => JSON_NUMBER.test(v)))
  }
  if (typeof value === 'boolean') {
    return enumIncludes(values, value) || (values.length > 0 && values.every((v) => v === 'true' || v === 'false'))
  }
  return false
}

/** Text is compared as written; a number also by value, so `1` matches a stored `1.0`. */
function enumIncludes(values: string[], value: unknown): boolean {
  if (values.includes(String(value))) return true
  return typeof value === 'number' && values.some((v) => JSON_NUMBER.test(v) && Number(v) === value)
}

function typeMatches(field: Pick<FieldShape, 'type' | 'enum_values'>, value: unknown): boolean {
  switch (field.type) {
    case 'string':
      return typeof value === 'string'
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
    case 'number':
      return typeof value === 'number'
    case 'boolean':
      return typeof value === 'boolean'
    case 'array':
      return Array.isArray(value)
    case 'object':
      return typeof value === 'object' && !Array.isArray(value)
    case 'enum':
      return typeof value === 'string' || isNonStringEnumValue(field.enum_values ?? [], value)
    default:
      return true
  }
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function outsideEnum(field: Pick<FieldShape, 'type' | 'enum_values'>, value: unknown): boolean {
  return field.type === 'enum' && !!field.enum_values?.length && !enumIncludes(field.enum_values, value)
}

function matchesShape(shape: FieldShape, value: unknown): boolean {
  if (value === null) return shape.nullable
  if (!typeMatches(shape, value) || outsideEnum(shape, value)) return false
  const { fields, item_shapes: itemShapes } = shape
  if (itemShapes && Array.isArray(value)) {
    return value.every((item) => itemShapes.some((option) => matchesShape(option, item)))
  }
  if (!fields) return true
  const objects: unknown[] = Array.isArray(value) ? value : [value]
  return objects.every((object) =>
    isJsonObject(object) &&
    fields.every((child) => {
      if (!Object.prototype.hasOwnProperty.call(object, child.name)) return !child.required
      return [child, ...(child.alternatives ?? [])].some((option) => matchesShape(option, object[child.name]))
    }),
  )
}

/** The other documented shape (`oneOf`/`anyOf`) `value` has, if any. */
function matchingAlternative(field: Field, value: unknown): FieldAlternative | undefined {
  return field.alternatives?.find((option) => !option.items && matchesShape(option, value))
}

/** The same for one item of a list whose items may have different shapes. */
function itemMatchesAlternative(field: Field | undefined, item: unknown): boolean {
  return field?.alternatives?.some((option) => option.items && matchesShape(option, item)) ?? false
}

/** resourceId → that Resource's own field list, pre-fetched by the caller (see
 * `useDriftValidation`'s BFS wavefront fetch) so nested-field recursion never needs
 * to fetch during validation itself. Absent/missing entries simply skip recursion
 * for that branch (e.g. still loading) rather than erroring. */
export type FieldsByResourceId = Map<string, Field[]>

function nestedKey(path: string, name: string): string {
  return path ? `${path}.${name}` : name
}

/** Validates each element of a JSON array root/field against the same field list —
 * shared by the root-array case below and the nested array-of-resource field case,
 * so a genuinely correct list response (`GET /users` → `[{...},{...}]`, the single most
 * common list-endpoint shape) doesn't get flagged just for being an array (audit F-O1). */
function validateArrayItems(
  fields: Field[],
  items: unknown[],
  fieldsByResourceId: FieldsByResourceId | undefined,
  keyPrefix: string,
  listField?: Field,
): DriftViolation[] {
  return items.flatMap((item, index): DriftViolation[] => {
    const itemKey = `${keyPrefix}[${index}]`
    if (itemMatchesAlternative(listField, item)) return []
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return [{ key: itemKey, type: 'type_mismatch', expected: 'object', actual: jsTypeOf(item) }]
    }
    return validateDrift(fields, item, fieldsByResourceId, itemKey)
  })
}

/** What is wrong with a present value: nothing when it has any documented shape, else how it differs
 * from the first one. */
function valueViolations(
  field: Field,
  value: unknown,
  fieldsByResourceId: FieldsByResourceId | undefined,
  key: string,
): DriftViolation[] {
  if (matchingAlternative(field, value)) return []
  if (value === null) {
    return field.nullable ? [] : [{ key, type: 'nullable_violation', expected: 'non-null', actual: 'null' }]
  }
  if (!typeMatches(field, value)) {
    return [{ key, type: 'type_mismatch', expected: field.type, actual: jsTypeOf(value) }]
  }
  if (outsideEnum(field, value)) {
    return [{ key, type: 'enum_breach', expected: (field.enum_values ?? []).join(' | '), actual: String(value) }]
  }

  const nestedFields = field.resource_id ? fieldsByResourceId?.get(field.resource_id) : undefined
  if (!nestedFields) return []
  if (field.type === 'object') return validateDrift(nestedFields, value, fieldsByResourceId, key)
  if (field.type === 'array') return validateArrayItems(nestedFields, value as unknown[], fieldsByResourceId, key, field)
  return []
}

export function validateDrift(
  fields: Field[],
  body: unknown,
  fieldsByResourceId?: FieldsByResourceId,
  path = '',
): DriftViolation[] {
  // A JSON array root is validated element-wise against the same field list, not flagged
  // outright — the earlier `not_an_object`-for-every-array fix (2026-08-17 audit F-O1)
  // closed the original false-green (schema passes on a broken list) by trading it for a
  // false-red on every correct one. An empty list has nothing to violate.
  if (Array.isArray(body)) {
    return validateArrayItems(fields, body, fieldsByResourceId, path || '(root)')
  }

  // Returning [] here (the old behaviour) is indistinguishable from "fully valid", so an
  // unparseable body or an HTML error page silently reported zero violations — a schema
  // assertion that passes without inspecting a single field. Report it explicitly instead.
  if (typeof body !== 'object' || body === null) {
    return [{
      key: path || '(root)',
      type: 'not_an_object',
      expected: 'object',
      actual: body === undefined ? 'no JSON body' : jsTypeOf(body),
    }]
  }

  const record = body as Record<string, unknown>
  const violations: DriftViolation[] = []

  for (const field of fields) {
    const hasKey = Object.prototype.hasOwnProperty.call(record, field.name)
    const value = record[field.name]
    const key = nestedKey(path, field.name)

    if (!hasKey) {
      if (field.required) {
        violations.push({ key, type: 'missing_required' })
      }
      continue
    }

    violations.push(...valueViolations(field, value, fieldsByResourceId, key))
  }

  return violations
}

function isFieldValueValid(field: Field, value: unknown): boolean {
  if (value === null) return field.nullable
  return typeMatches(field, value) && !outsideEnum(field, value)
}

/** The other documented shape a value has when it doesn't fit the field's first one. */
function alternativeInUse(field: Field, value: unknown, fieldsByResourceId: FieldsByResourceId | undefined): FieldAlternative | undefined {
  const other = matchingAlternative(field, value)
  if (!other) return undefined
  const firstShape = { ...field, alternatives: field.alternatives?.filter((option) => option.items) ?? null }
  return valueViolations(firstShape, value, fieldsByResourceId, '').length > 0 ? other : undefined
}

/** Full expected-vs-actual checklist for every field on the resource, including fields
 * that are simply absent (whether or not that absence is a violation) — unlike
 * `validateDrift`, which only reports violations. */
export function buildFieldChecklist(
  fields: Field[],
  body: unknown,
  fieldsByResourceId?: FieldsByResourceId,
  path = '',
): FieldChecklistEntry[] {
  // A JSON array root is checked item by item, as `validateDrift` does, instead of reading the
  // array as an object with none of the fields.
  if (Array.isArray(body)) {
    return body.flatMap((item, index) =>
      buildFieldChecklist(fields, item, fieldsByResourceId, `${path || '(root)'}[${index}]`),
    )
  }

  const record =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {}

  const entries: FieldChecklistEntry[] = []

  for (const field of fields) {
    const hasKey = Object.prototype.hasOwnProperty.call(record, field.name)
    const key = nestedKey(path, field.name)

    if (!hasKey) {
      entries.push({
        key,
        type: field.type,
        required: field.required,
        status: field.required ? 'missing_required' : 'missing_optional',
      })
      continue
    }

    const value = record[field.name]
    // Listed as one valid entry: the first shape's nested fields don't describe this value.
    const other = alternativeInUse(field, value, fieldsByResourceId)
    if (other) {
      entries.push({ key, type: other.type ?? field.type, required: field.required, status: 'present_valid' })
      continue
    }
    entries.push({
      key,
      type: field.type,
      required: field.required,
      status: isFieldValueValid(field, value) ? 'present_valid' : 'present_invalid',
    })

    if (!field.resource_id || value === null) continue
    const nestedFields = fieldsByResourceId?.get(field.resource_id)
    if (!nestedFields) continue

    if (field.type === 'object') {
      entries.push(...buildFieldChecklist(nestedFields, value, fieldsByResourceId, key))
    } else if (field.type === 'array' && Array.isArray(value)) {
      value.forEach((item, index) => {
        const itemKey = `${key}[${index}]`
        const fitsFirst = validateArrayItems(nestedFields, [item], fieldsByResourceId, key).length === 0
        if (!fitsFirst && itemMatchesAlternative(field, item)) return
        entries.push(...buildFieldChecklist(nestedFields, item, fieldsByResourceId, itemKey))
      })
    }
  }

  return entries
}
