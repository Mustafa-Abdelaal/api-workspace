import type { Endpoint } from '@/types/endpoint'
import type { Field, FieldType } from '@/types/field'
import type { FieldsByResourceId } from '@/lib/driftValidator'

/** The part of an endpoint that says how it returns its Resource (ADR 030 §1). */
export type ResponseShapeSource = Pick<Endpoint, 'resource_id' | 'response_shape' | 'response_wrapped'>

/** Ids of the built-in field lists a paginator response nests — not stored Resources, so they
 *  never collide with a real (ULID) resource id. */
export const PAGINATOR_LINKS_ID = 'builtin:paginator-links'
export const PAGINATOR_META_ID = 'builtin:paginator-meta'
export const PAGINATOR_META_LINK_ID = 'builtin:paginator-meta-link'

interface BuiltinFieldOptions {
  nullable?: boolean
  required?: boolean
  resourceId?: string
}

function builtinField(owner: string, name: string, type: FieldType, options: BuiltinFieldOptions = {}): Field {
  return {
    id: `${owner}:${name}`,
    fieldable_id: owner,
    fieldable_type: 'endpoint',
    name,
    type,
    required: options.required ?? true,
    nullable: options.nullable ?? false,
    default_value: null,
    example: null,
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: options.resourceId ?? null,
    created_at: '',
    updated_at: '',
  }
}

/** Laravel's length-aware paginator `links`, `meta` and `meta.links[]` (ADR 030 §1). Simple and
 *  cursor paginators differ and aren't modeled. */
export const BUILTIN_FIELD_LISTS: FieldsByResourceId = new Map<string, Field[]>([
  [PAGINATOR_LINKS_ID, ['first', 'last', 'prev', 'next'].map((name) => builtinField(PAGINATOR_LINKS_ID, name, 'string', { nullable: true }))],
  [
    PAGINATOR_META_ID,
    [
      builtinField(PAGINATOR_META_ID, 'current_page', 'integer'),
      builtinField(PAGINATOR_META_ID, 'from', 'integer', { nullable: true }),
      builtinField(PAGINATOR_META_ID, 'last_page', 'integer'),
      builtinField(PAGINATOR_META_ID, 'links', 'array', { resourceId: PAGINATOR_META_LINK_ID }),
      builtinField(PAGINATOR_META_ID, 'path', 'string', { nullable: true }),
      builtinField(PAGINATOR_META_ID, 'per_page', 'integer'),
      builtinField(PAGINATOR_META_ID, 'to', 'integer', { nullable: true }),
      builtinField(PAGINATOR_META_ID, 'total', 'integer'),
    ],
  ],
  [
    PAGINATOR_META_LINK_ID,
    [
      builtinField(PAGINATOR_META_LINK_ID, 'url', 'string', { nullable: true }),
      builtinField(PAGINATOR_META_LINK_ID, 'label', 'string'),
      builtinField(PAGINATOR_META_LINK_ID, 'active', 'boolean'),
    ],
  ],
])

/** True when the body sits under a `data` key: always for a paginator, otherwise per the flag. */
export function isUnderData(endpoint: ResponseShapeSource): boolean {
  return endpoint.response_shape === 'paginated' || endpoint.response_wrapped
}

/**
 * The fields at the root of the endpoint's response body (ADR 030 §1, §2), as one list the drift
 * validator, the checklist and the token-path picker already understand:
 *
 * - under `data`: `data` (the Resource, or an array of it), a paginator's `links` and `meta`, then
 *   the endpoint's extra fields beside them;
 * - not under `data`: the Resource's own fields with the extras merged in. A bare list is an array
 *   at the root, so the validator checks each item against the Resource's fields and the extras
 *   have nowhere to go.
 *
 * An extra field replaces a Resource field of the same name. Null when no Resource is linked.
 */
export function buildResponseRoot(
  endpoint: ResponseShapeSource,
  resourceFields: Field[],
  extraFields: Field[],
): Field[] | null {
  const resourceId = endpoint.resource_id
  if (!resourceId) return null

  const isList = endpoint.response_shape !== 'single'
  if (!isUnderData(endpoint)) {
    if (isList) return resourceFields
    const overridden = new Set(extraFields.map((field) => field.name))
    return [...resourceFields.filter((field) => !overridden.has(field.name)), ...extraFields]
  }

  const owner = `builtin:${endpoint.response_shape}`
  const root: Field[] = [builtinField(owner, 'data', isList ? 'array' : 'object', { resourceId })]
  if (endpoint.response_shape === 'paginated') {
    root.push(
      builtinField(owner, 'links', 'object', { resourceId: PAGINATOR_LINKS_ID }),
      builtinField(owner, 'meta', 'object', { resourceId: PAGINATOR_META_ID }),
    )
  }
  const taken = new Set(root.map((field) => field.name))

  return [...root, ...extraFields.filter((field) => !taken.has(field.name))]
}

/** `fieldsByResourceId` plus the built-in paginator lists, so a root from `buildResponseRoot` can be
 *  walked by `validateDrift`, `buildFieldChecklist` and `flattenResourceFieldPaths`. */
export function withBuiltinFieldLists(fieldsByResourceId: FieldsByResourceId): FieldsByResourceId {
  return new Map([...BUILTIN_FIELD_LISTS, ...fieldsByResourceId])
}

/** Human wording for the shape, e.g. "Paginated list" or "Single object under data". */
export function describeResponseShape(endpoint: ResponseShapeSource): string {
  if (endpoint.response_shape === 'paginated') return 'Paginated list under data'
  const noun = endpoint.response_shape === 'list' ? 'List' : 'Single object'

  return endpoint.response_wrapped ? `${noun} under data` : `${noun}, not under data`
}

/** How deep a response key may sit and still be matched to the Resource's field names by "View in
 *  contract": the unwrapped depths JsonTreeNode documents, plus one level for the `data` key. */
export function contractFieldMaxDepth(endpoint: ResponseShapeSource): number {
  return isUnderData(endpoint) ? 3 : 2
}

/** A bare list is an array at the root, so a path into its items starts at the first one: `0.id`. */
export function rootPathPrefix(endpoint: ResponseShapeSource): string {
  return endpoint.response_shape === 'list' && !endpoint.response_wrapped ? '0' : ''
}
