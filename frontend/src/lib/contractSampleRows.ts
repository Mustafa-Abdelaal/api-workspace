import type { Field, FieldType } from '@/types/field'
import type { FormBodyRow } from '@/types/request'

/** The value a type falls back to when the contract gives neither an example, a default nor a
 *  generated sample (an enum's first value, `[]`, `{}`; `OpenApiMapper::placeholder`). */
function placeholder(type: FieldType, enumValues: string[] | null): { value: string; literal: boolean } {
  switch (type) {
    case 'integer':
    case 'number': return { value: '0', literal: true }
    case 'boolean': return { value: 'false', literal: true }
    case 'array': return { value: '[]', literal: true }
    case 'object': return { value: '{}', literal: true }
    case 'enum': return { value: enumValues?.[0] ?? '', literal: false }
    default: return { value: '', literal: false }
  }
}

/** Whether `text` is a typed value of a non-text field (`42`, `true`, `[1]`, `{}`), sent as that type. */
function isTypedValue(type: FieldType, text: string): boolean {
  if (type === 'string' || type === 'enum') return false
  try {
    const parsed: unknown = JSON.parse(text)
    return typeof parsed !== 'string'
  } catch {
    return false
  }
}

/** A request field's sample as a Form row (ADR 038 §4): its example, then its default, then the
 *  generated sample (`sample_value`, the one the "From contract" example uses), then the type's placeholder. Switched on only for a required field, as query rows are seeded
 *  (`enabled = required`, §3), so an optional field is left out until someone switches it on.
 *  Marked `sample`: shown muted and sent as shown when on, but never saved until someone edits it. */
export function contractSampleRow(field: Field): FormBodyRow {
  const given = field.example ?? field.default_value ?? field.sample_value
  const { value, literal } = given !== null
    ? { value: given, literal: isTypedValue(field.type, given) }
    : placeholder(field.type, field.enum_values)
  return { id: crypto.randomUUID(), key: field.name, value, enabled: field.required, ...(literal ? { literal: true } : {}), sample: true }
}

/** The Run view's merge of a source-managed endpoint's body (ADR 038 §4): one sample row for each
 *  request field the rows don't have yet, in the contract's order. The team's rows (its saved
 *  values) stay first and as they are, so opening the endpoint is not an unsaved change. */
export function contractSampleRows(fields: Field[], rows: FormBodyRow[]): FormBodyRow[] {
  const keys = new Set(rows.map((row) => row.key))
  return fields.filter((field) => !keys.has(field.name)).map(contractSampleRow)
}

/** The rows that are the team's: everything but untouched samples. A Save writes only these. */
export function teamFormRows(rows: FormBodyRow[]): FormBodyRow[] {
  return rows.some((row) => row.sample) ? rows.filter((row) => !row.sample) : rows
}
