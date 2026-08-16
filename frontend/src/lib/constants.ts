import type { HttpMethod } from '@/types/endpoint'
import type { FieldType } from '@/types/field'

/**
 * Sanctum device name sent with every login request.
 * Sanctum revokes the existing token for this name before issuing a new one,
 * keeping personal_access_tokens bounded to one row per user-device pair.
 * Import this constant wherever the device name is needed — never repeat the string.
 */
export const SANCTUM_DEVICE_NAME = 'Web Browser'

/**
 * HTTP methods that carry a request body.
 * Used by three consumers that must all agree on the set:
 *   - RequestPanel    → enables/disables the Body sub-tab
 *   - BodyEditor      → decides whether to render the textarea at all
 *   - useRequestExecution → sets Content-Type and attaches the body to the fetch init
 *
 * A divergent copy in any of those files would silently desync the UI from the
 * actual request — e.g., the Body tab is disabled but the body is still sent.
 * Keeping the set here makes a future change (add HEAD, add OPTIONS) a single edit.
 */
export const BODY_METHODS = new Set<HttpMethod>(['POST', 'PUT', 'PATCH'])

/** All HTTP methods the backend's HttpMethod enum accepts, in display order. */
export const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/**
 * All valid field types accepted by the backend FieldType enum.
 * Single source of truth for the type <Select> in FieldRow.
 */
export const FIELD_TYPES: FieldType[] = [
  'string',
  'integer',
  'number',
  'boolean',
  'array',
  'object',
  'enum',
]

/**
 * Field types whose nested-reference assignment (nested_dto_id / nested_resource_id)
 * is deferred to a future phase. Until implemented, the type selector hides these
 * options entirely rather than surfacing them as disabled/roadmap-labeled choices.
 */
export const NESTED_FIELD_TYPES = new Set<FieldType>(['array', 'object'])

/**
 * How long (ms) field lists are considered fresh in the TanStack Query cache.
 * Fields change infrequently — 30 s avoids redundant refetches when the user
 * reopens the same resource/DTO dialog without modifying anything.
 */
export const FIELD_STALE_TIME_MS = 30_000

/**
 * Color per field type, matching docs/rules/postman-ui.md's Field Types semantics.
 * Shared by every inferred-field checklist (ExtractResourceDialog, GenerateDTODialog).
 */
export const FIELD_TYPE_COLOR: Record<string, string> = {
  string: 'text-blue-700 dark:text-blue-400',
  integer: 'text-orange-700 dark:text-orange-400',
  number: 'text-orange-700 dark:text-orange-400',
  boolean: 'text-yellow-700 dark:text-yellow-400',
  array: 'text-purple-700 dark:text-purple-400',
  object: 'text-purple-700 dark:text-purple-400',
  enum: 'text-green-700 dark:text-green-400',
}
