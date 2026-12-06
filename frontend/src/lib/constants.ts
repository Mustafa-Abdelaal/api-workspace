import type { HttpMethod } from '@/types/endpoint'
import type { FieldType } from '@/types/field'

const DEVICE_ID_KEY = 'postboy:device-id'

/**
 * Sanctum device name sent with every login request: one stable name per client (this browser
 * profile or the desktop app), e.g. `Web Browser · k3j9x2ab`. The server replaces only the token
 * with the same name, so signing in on a second client leaves the first one signed in. The id
 * is kept in localStorage; where storage is blocked a fresh id per login still works, it just
 * leaves the previous token to expire on its own.
 * Call this wherever the device name is needed — never build the string elsewhere.
 */
export function getSanctumDeviceName(): string {
  let id: string | null
  try {
    id = localStorage.getItem(DEVICE_ID_KEY)
  } catch {
    id = null
  }
  if (!id) {
    // getRandomValues (unlike randomUUID) also exists on a plain-http origin.
    id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')
    try {
      localStorage.setItem(DEVICE_ID_KEY, id)
    } catch {
      // Storage is blocked: the id lives for this login only.
    }
  }
  return `Web Browser · ${id}`
}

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
 * HEAD and OPTIONS stay out (deferred); GET and DELETE are in, as Postman and Insomnia send them.
 */
export const BODY_METHODS = new Set<HttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

/** Methods whose request opens on the Body sub-tab: the ones a body is the point of. GET and DELETE
 *  can carry one too (as in Postman and Insomnia) but open on Params. */
export const BODY_FIRST_METHODS = new Set<HttpMethod>(['POST', 'PUT', 'PATCH'])

/** Methods that can carry a body although some servers ignore it: the Body tab says so. */
export const OPTIONAL_BODY_METHODS = new Set<HttpMethod>(['GET', 'DELETE'])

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
