import type { Field } from '@/types/field'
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

function typeMatches(field: Field, value: unknown): boolean {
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
): DriftViolation[] {
  return items.flatMap((item, index): DriftViolation[] => {
    const itemKey = `${keyPrefix}[${index}]`
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return [{ key: itemKey, type: 'type_mismatch', expected: 'object', actual: jsTypeOf(item) }]
    }
    return validateDrift(fields, item, fieldsByResourceId, itemKey)
  })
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

    if (value === null) {
      if (!field.nullable) {
        violations.push({ key, type: 'nullable_violation', expected: 'non-null', actual: 'null' })
      }
      continue
    }

    if (!typeMatches(field, value)) {
      violations.push({
        key,
        type: 'type_mismatch',
        expected: field.type,
        actual: jsTypeOf(value),
      })
      continue
    }

    if (
      field.type === 'enum' &&
      Array.isArray(field.enum_values) &&
      field.enum_values.length > 0 &&
      !enumIncludes(field.enum_values, value)
    ) {
      violations.push({
        key,
        type: 'enum_breach',
        expected: field.enum_values.join(' | '),
        actual: String(value),
      })
      continue
    }

    if (!field.resource_id) continue
    const nestedFields = fieldsByResourceId?.get(field.resource_id)
    if (!nestedFields) continue

    if (field.type === 'object') {
      violations.push(...validateDrift(nestedFields, value, fieldsByResourceId, key))
    } else if (field.type === 'array') {
      violations.push(...validateArrayItems(nestedFields, value as unknown[], fieldsByResourceId, key))
    }
  }

  return violations
}

function isFieldValueValid(field: Field, value: unknown): boolean {
  if (value === null) return field.nullable
  if (!typeMatches(field, value)) return false
  if (
    field.type === 'enum' &&
    Array.isArray(field.enum_values) &&
    field.enum_values.length > 0 &&
    !enumIncludes(field.enum_values, value)
  ) {
    return false
  }
  return true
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
        entries.push(...buildFieldChecklist(nestedFields, item, fieldsByResourceId, `${key}[${index}]`))
      })
    }
  }

  return entries
}
