import type { FieldType } from '@/types/field'

export interface InferredField {
  key: string
  type: FieldType
  nullable: boolean
}

export interface SkippedKey {
  key: string
  kind: 'array' | 'object'
  arrayLength?: number
}

export interface InferJsonTypesResult {
  fields: InferredField[]
  skipped: SkippedKey[]
}

export function inferJsonTypes(obj: unknown): InferJsonTypesResult {
  const fields: InferredField[] = []
  const skipped: SkippedKey[] = []

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { fields, skipped }
  }

  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (value === null) {
      fields.push({ key, type: 'string', nullable: true })
    } else if (Array.isArray(value)) {
      skipped.push({ key, kind: 'array', arrayLength: value.length })
    } else if (typeof value === 'object') {
      skipped.push({ key, kind: 'object' })
    } else if (typeof value === 'boolean') {
      fields.push({ key, type: 'boolean', nullable: false })
    } else if (typeof value === 'number') {
      fields.push({ key, type: Number.isInteger(value) ? 'integer' : 'number', nullable: false })
    } else {
      // string (covers ISO date strings — shown as 'string' per spec)
      fields.push({ key, type: 'string', nullable: false })
    }
  }

  return { fields, skipped }
}
