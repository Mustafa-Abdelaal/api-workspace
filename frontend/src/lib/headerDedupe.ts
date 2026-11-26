import type { ProjectDefaultHeader } from '@/types/project'

/** Case/whitespace-insensitive header-key comparison key, shared by every
 * dedup/suppression check below. */
export function normalizeHeaderKey(key: string): string {
  return key.trim().toLowerCase()
}

/** Removes project default headers that share a normalized key with an earlier
 * entry in the list — protects every consumer from duplicate rows in the
 * underlying `project_default_headers` data (e.g. `Content-Type`/`content-type`
 * both persisted), regardless of how the bad data was created. Keeps the first
 * occurrence, matching the list's existing `order`-sorted arrival from the
 * backend (Phase 6.2 P0-2). */
export function dedupeProjectDefaultHeaders(headers: ProjectDefaultHeader[]): ProjectDefaultHeader[] {
  const seen = new Set<string>()
  const result: ProjectDefaultHeader[] = []
  for (const header of headers) {
    const key = normalizeHeaderKey(header.key)
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(header)
  }
  return result
}

/** The project default headers that should render for a given set of "own"
 * headers (an endpoint's draft headers, or a Scenario Suite step's headers):
 * deduped against themselves first, then suppressed by any key the caller's
 * own headers already override (case-insensitive). Shared by every surface
 * that lists a project's default headers — `HeadersEditor.tsx` and
 * `ScenarioStepCard.tsx` — so the dedup fix can't drift out of sync between
 * them again (Phase 6.2 P0-2/P1-3). */
export function getVisibleProjectDefaultHeaders(
  projectDefaultHeaders: ProjectDefaultHeader[],
  ownHeaders: Array<{ key: string }>,
): ProjectDefaultHeader[] {
  const ownKeys = new Set(
    ownHeaders.map((h) => normalizeHeaderKey(h.key)).filter((key) => key.length > 0),
  )
  return dedupeProjectDefaultHeaders(projectDefaultHeaders).filter(
    (header) => !ownKeys.has(normalizeHeaderKey(header.key)),
  )
}

/** Writes `key`/`value` into `headers`, first deleting any existing entry whose key
 * matches case/whitespace-insensitively. Plain `headers[key] = value` lets two builder
 * writes that differ only in case (e.g. an auto-set `Content-Type` and a project default
 * `content-type`) survive as two distinct object keys — `fetch`'s `Headers` (and Guzzle's
 * PSR-7 `setHeaders` on the proxy path) then merge same-name-different-case headers into
 * one comma-joined wire value instead of the later write overriding the earlier one
 * (audit F-H1). Every header write in a request builder should go through this instead of
 * direct assignment so only one key ever survives per normalized name, with whichever
 * write happened last (i.e. highest precedence) winning outright. */
export function setHeader(headers: Record<string, string>, key: string, value: string): void {
  const normalized = normalizeHeaderKey(key)
  for (const existing of Object.keys(headers)) {
    if (normalizeHeaderKey(existing) === normalized) delete headers[existing]
  }
  headers[key] = value
}

/** What `redactAuthorizationHeader` writes in place of a real `Authorization` value — a
 *  placeholder, never something to send (loading history/examples back skips it). */
export const REDACTED_HEADER_VALUE = '[redacted]'

// Heuristic for "this variable probably holds a secret" (2026-08-20 UX audit P2-11). There's no
// explicit "is secret" flag on a variable, so this mirrors the same judgment call a developer
// makes when naming one. Shared by the Variables panel, the environment comparison and the
// Workflow run's masking (UX-workflow-secrets-in-run-history).
const SECRET_LIKE_KEY = /token|secret|password|passwd|auth|key|credential/i

/** Whether a variable name (or a JSON path) looks like it holds a credential. */
export function looksSecretLike(key: string): boolean {
  return SECRET_LIKE_KEY.test(key)
}

/** Masks the resolved `Authorization` header value (case/whitespace-insensitive key
 * match, same scope `HeadersEditor.tsx`'s reveal toggle already uses) before a request
 * is written to shared, per-endpoint request history — that history is readable by any
 * project member, and was otherwise persisting live Bearer/Basic credentials verbatim
 * (audit F-A10). Never used on the request actually dispatched over the wire. */
export function redactAuthorizationHeader(
  headers: Record<string, string>,
  /** Further credential header names to mask — e.g. an API-key auth's `X-API-Key`. */
  alsoRedact: string[] = [],
): Record<string, string> {
  const masked = new Set(['authorization', ...alsoRedact.map(normalizeHeaderKey)])
  const redacted: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    redacted[key] = masked.has(normalizeHeaderKey(key)) ? REDACTED_HEADER_VALUE : value
  }
  return redacted
}

/** Masks each `keys` param's value in `url` (raw key or its decoded form), anywhere after
 *  the path — `?`, `&` and `#` all start a pair, since `appendQueryParams` can put an auth
 *  param inside a `#fragment` (`#top&key=…`, or `#top?key=…` when the URL had no `?`). */
function redactQueryParams(url: string, keys: string[]): string {
  if (keys.length === 0) return url
  const start = url.search(/[?#]/)
  if (start === -1) return url
  const decode = (text: string) => {
    try { return decodeURIComponent(text) } catch { return text }
  }
  const tail = url.slice(start).replace(/([?&#])([^=&?#]+)=([^&#]*)/g, (pair, sep: string, key: string) =>
    keys.includes(key) || keys.includes(decode(key)) ? `${sep}${key}=${REDACTED_HEADER_VALUE}` : pair,
  )
  return url.slice(0, start) + tail
}

/** A URL without the query parameters `redactQueryParams` masked: a masked credential can't be sent again, so the
 *  quick request's log entry loads without it and the Auth tab sends its own (UX-scratchpad-auth-mask). */
export function dropRedactedQueryParams(url: string): string {
  const start = url.indexOf('?')
  if (start === -1) return url
  const hashAt = url.indexOf('#', start)
  const end = hashAt === -1 ? url.length : hashAt
  const pairs = url.slice(start + 1, end).split('&')
  const kept = pairs.filter((pair) => pair.slice(pair.indexOf('=') + 1) !== REDACTED_HEADER_VALUE)
  if (kept.length === pairs.length) return url
  return url.slice(0, start) + (kept.length > 0 ? `?${kept.join('&')}` : '') + url.slice(end)
}

/**
 * The copy of a dispatched request that may be shown to other project members — shared
 * History and Examples. Masks the headers with the response header rule plus `Cookie`
 * (`redactSharedRequestHeaders`) and the credential the effective auth injected
 * (`authInjectionKeys`): an API key's header, or its query param in the URL.
 * Never used on the request actually dispatched over the wire.
 */
export function redactSharedRequest<T extends { url: string; headers: Record<string, string> }>(
  request: T,
  credentialKeys: { headers: string[]; query: string[] },
): T {
  return {
    ...request,
    url: redactQueryParams(request.url, credentialKeys.query),
    headers: redactSharedRequestHeaders(request.headers, credentialKeys.headers),
  }
}

// Headers whose names contain `auth` or `credential` but hold no secret — an auth challenge
// (`Bearer realm="api"`), a CORS flag, granted/accepted OAuth scopes — kept as received.
const NON_SECRET_RESPONSE_HEADERS = new Set([
  'www-authenticate',
  'proxy-authenticate',
  'access-control-allow-credentials',
  'x-oauth-scopes',
  'x-accepted-oauth-scopes',
])

/**
 * The copy of a response's headers that may be shown to other project members — a saved Example,
 * which a Postman export also writes into the collection file (UX-examples-text-headers). Masks
 * `Authorization` (a refreshed token some APIs return), `Set-Cookie`, the credential headers the
 * request's auth injected (an echoed API key) and any header whose name looks like a credential
 * (`X-Auth-Token`, `access-token`), except `NON_SECRET_RESPONSE_HEADERS`.
 */
export function redactSharedResponseHeaders(
  headers: Record<string, string>,
  credentialHeaders: string[],
): Record<string, string> {
  const masked = redactAuthorizationHeader(headers, [...credentialHeaders, 'set-cookie'])
  return Object.fromEntries(Object.entries(masked).map(([key, value]) => [
    key,
    looksSecretLike(key) && !NON_SECRET_RESPONSE_HEADERS.has(normalizeHeaderKey(key)) ? REDACTED_HEADER_VALUE : value,
  ]))
}

/**
 * A sent request's headers as they may be shown to other project members (UX-request-header-masking-gap):
 * the response header rule plus `Cookie` — `Authorization`, `Cookie`, the `credentialHeaders` the auth
 * injected and any header whose name looks like a credential (`X-Auth-Token`, `X-Session-Key`).
 */
export function redactSharedRequestHeaders(
  headers: Record<string, string>,
  credentialHeaders: string[],
): Record<string, string> {
  return redactSharedResponseHeaders(headers, [...credentialHeaders, 'cookie'])
}

const TOKEN_REQUEST_SECRET_FIELDS = ['client_secret', 'code', 'code_verifier', 'refresh_token']
const TOKEN_RESPONSE_SECRET_FIELDS = ['access_token', 'refresh_token', 'id_token']

/** Masks each `fields` value in a form-encoded body, leaving every other pair as sent. */
function redactFormFields(body: string, fields: string[]): string {
  return body
    .split('&')
    .map((pair) => {
      const [rawKey] = pair.split('=', 1)
      let key = rawKey
      try { key = decodeURIComponent(rawKey.replace(/\+/g, ' ')) } catch { /* keep raw key */ }
      return fields.includes(key) ? `${rawKey}=${REDACTED_HEADER_VALUE}` : pair
    })
    .join('&')
}

function headerValue(headers: Record<string, string>, name: string): string {
  const match = Object.keys(headers).find((key) => normalizeHeaderKey(key) === name)
  return match ? headers[match] : ''
}

/** A token response body with its tokens masked: a JSON object's top-level token
 *  fields in place, a form-encoded body's the same way, anything else as a whole. */
function redactTokenResponseBody(body: string, headers: Record<string, string>): string {
  if (!body) return body
  try {
    const parsed: unknown = JSON.parse(body)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const masked = { ...(parsed as Record<string, unknown>) }
      for (const field of TOKEN_RESPONSE_SECRET_FIELDS) {
        if (field in masked) masked[field] = REDACTED_HEADER_VALUE
      }
      return JSON.stringify(masked)
    }
  } catch {
    // Not JSON — fall through to the form-encoded / whole-body cases.
  }
  if (headerValue(headers, 'content-type').toLowerCase().includes('application/x-www-form-urlencoded')) {
    return redactFormFields(body, TOKEN_RESPONSE_SECRET_FIELDS)
  }
  return REDACTED_HEADER_VALUE
}

/**
 * The copy of an OAuth2 token exchange that may be written to shared History (ADR 026 §7):
 * the request's `Authorization` header (client authentication) and its `client_secret`,
 * `code`, `code_verifier` and `refresh_token` form fields; the response's `access_token`,
 * `refresh_token` and `id_token`. A failed exchange is masked the same way, since its
 * body can still carry a live token. Never used on the request actually dispatched.
 */
export function redactTokenExchange<
  Req extends { headers: Record<string, string>; body: string | null },
  Res extends { headers: Record<string, string>; body: string },
>(request: Req, response: Res): { request: Req; response: Res } {
  return {
    request: {
      ...request,
      headers: redactSharedRequestHeaders(request.headers, []),
      body: request.body ? redactFormFields(request.body, TOKEN_REQUEST_SECRET_FIELDS) : request.body,
    },
    response: { ...response, body: redactTokenResponseBody(response.body, response.headers) },
  }
}
