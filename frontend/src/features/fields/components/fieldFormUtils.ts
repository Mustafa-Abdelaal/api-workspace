import type { Field, FieldType } from '@/types/field'

// ── Field row grid ────────────────────────────────────────────────────────────

/** The one column template every contract field row shares — request table, extra response keys,
 *  the Resource tree and inherited fields — so name, type and presence line up at any nesting depth:
 *  name · type · presence tags · details · row actions. */
export const FIELD_ROW_GRID =
  'grid grid-cols-[minmax(8rem,14rem)_minmax(5.5rem,13rem)_8.5rem_minmax(0,1fr)_3.5rem] items-center gap-x-2'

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
