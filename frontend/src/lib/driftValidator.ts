import type { Field } from '@/types/field'
import type { DriftViolation } from '@/types/drift'

function jsTypeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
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
      return typeof value === 'string'
    default:
      return true
  }
}

export function validateDrift(fields: Field[], body: unknown): DriftViolation[] {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return []
  }

  const record = body as Record<string, unknown>
  const violations: DriftViolation[] = []

  for (const field of fields) {
    const hasKey = Object.prototype.hasOwnProperty.call(record, field.name)
    const value = record[field.name]

    if (!hasKey) {
      if (field.required) {
        violations.push({ key: field.name, type: 'missing_required' })
      }
      continue
    }

    if (value === null) {
      if (!field.nullable) {
        violations.push({ key: field.name, type: 'nullable_violation', expected: 'non-null', actual: 'null' })
      }
      continue
    }

    if (!typeMatches(field, value)) {
      violations.push({
        key: field.name,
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
      !field.enum_values.includes(value as string)
    ) {
      violations.push({
        key: field.name,
        type: 'enum_breach',
        expected: field.enum_values.join(' | '),
        actual: String(value),
      })
    }
  }

  return violations
}
