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

export interface JsonTreeBranch {
  key: string
  kind: 'object' | 'array'
  arrayLength?: number
  node: JsonTreeNode
}

export interface JsonTreeNode {
  fields: InferredField[]
  branches: JsonTreeBranch[]
  opaque: SkippedKey[]
}

/**
 * Like `inferJsonTypes`, but recurses into nested objects and arrays-of-objects
 * instead of treating them as opaque leaves — powers the Extract Resource tree
 * walker's multi-resource, arbitrary-depth extraction. Arrays of scalars (or of
 * arrays, or empty arrays) stay a single opaque leaf, same as `inferJsonTypes`,
 * since extracting a resource only makes sense for arrays of objects.
 */
export function inferJsonTree(obj: unknown): JsonTreeNode {
  const fields: InferredField[] = []
  const branches: JsonTreeBranch[] = []
  const opaque: SkippedKey[] = []

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return { fields, branches, opaque }
  }

  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (value === null) {
      fields.push({ key, type: 'string', nullable: true })
    } else if (Array.isArray(value)) {
      const [first] = value
      if (first !== null && typeof first === 'object' && !Array.isArray(first)) {
        branches.push({ key, kind: 'array', arrayLength: value.length, node: inferJsonTree(first) })
      } else {
        opaque.push({ key, kind: 'array', arrayLength: value.length })
      }
    } else if (typeof value === 'object') {
      branches.push({ key, kind: 'object', node: inferJsonTree(value) })
    } else if (typeof value === 'boolean') {
      fields.push({ key, type: 'boolean', nullable: false })
    } else if (typeof value === 'number') {
      fields.push({ key, type: Number.isInteger(value) ? 'integer' : 'number', nullable: false })
    } else {
      fields.push({ key, type: 'string', nullable: false })
    }
  }

  return { fields, branches, opaque }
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
