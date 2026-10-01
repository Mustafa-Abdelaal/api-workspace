import type { Field, FieldType } from '@/types/field'

// ── Field type badge ──────────────────────────────────────────────────────────

export const TYPE_COLORS: Record<FieldType, string> = {
  string:  'text-blue-700 dark:text-blue-400',
  integer: 'text-orange-700 dark:text-orange-400',
  number:  'text-orange-700 dark:text-orange-400',
  boolean: 'text-yellow-700 dark:text-yellow-400',
  array:   'text-purple-700 dark:text-purple-400',
  object:  'text-purple-700 dark:text-purple-400',
  enum:    'text-green-700 dark:text-green-400',
}

/** Mirrors the backend's `FieldDTO::DESCRIPTION_MAX`. */
export const FIELD_DESCRIPTION_MAX = 10000

// ── Local form state (shared by FieldRow and NewFieldRow) ─────────────────────

export interface FieldForm {
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
  default_value: string
  example: string
  description: string
  /** Comma-separated string; split on save when type === 'enum'. */
  enum_values_text: string
}

export function defaultForm(field?: Field): FieldForm {
  return {
    name:             field?.name ?? '',
    type:             field?.type ?? 'string',
    required:         field?.required ?? false,
    nullable:         field?.nullable ?? false,
    default_value:    field?.default_value ?? '',
    example:          field?.example ?? '',
    description:      field?.description ?? '',
    enum_values_text: field?.enum_values?.join(', ') ?? '',
  }
}
