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

/** Masks the resolved `Authorization` header value (case/whitespace-insensitive key
 * match, same scope `HeadersEditor.tsx`'s reveal toggle already uses) before a request
 * is written to shared, per-endpoint request history — that history is readable by any
 * project member, and was otherwise persisting live Bearer/Basic credentials verbatim
 * (audit F-A10). Never used on the request actually dispatched over the wire. */
export function redactAuthorizationHeader(headers: Record<string, string>): Record<string, string> {
  const redacted: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    redacted[key] = normalizeHeaderKey(key) === 'authorization' ? '[redacted]' : value
  }
  return redacted
}
