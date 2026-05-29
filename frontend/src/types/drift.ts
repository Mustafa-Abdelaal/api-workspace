export type DriftViolationType =
  | 'missing_required'
  | 'type_mismatch'
  | 'nullable_violation'
  | 'enum_breach'

export interface DriftViolation {
  key: string
  type: DriftViolationType
  expected?: string
  actual?: string
}
