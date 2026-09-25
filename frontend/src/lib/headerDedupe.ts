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

/**
 * The copy of a dispatched request that may be shown to other project members — shared
 * History and Examples. Masks `Authorization` plus the credential the effective auth
 * injected (`authInjectionKeys`): an API key's header, or its query param in the URL.
 * Never used on the request actually dispatched over the wire.
 */
export function redactSharedRequest<T extends { url: string; headers: Record<string, string> }>(
  request: T,
  credentialKeys: { headers: string[]; query: string[] },
): T {
  return {
    ...request,
    url: redactQueryParams(request.url, credentialKeys.query),
    headers: redactAuthorizationHeader(request.headers, credentialKeys.headers),
  }
}
