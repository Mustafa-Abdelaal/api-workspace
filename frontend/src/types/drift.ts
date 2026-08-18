export type DriftViolationType =
  | 'missing_required'
  | 'type_mismatch'
  | 'nullable_violation'
  | 'enum_breach'
  | 'not_an_object'

export interface DriftViolation {
  key: string
  type: DriftViolationType
  expected?: string
  actual?: string
}

export type FieldChecklistStatus =
  | 'present_valid'
  | 'present_invalid'
  | 'missing_required'
  | 'missing_optional'

export interface FieldChecklistEntry {
  key: string
  type: string
  required: boolean
  status: FieldChecklistStatus
}
