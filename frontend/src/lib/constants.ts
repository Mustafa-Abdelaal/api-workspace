import type { HttpMethod } from '@/types/endpoint'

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
