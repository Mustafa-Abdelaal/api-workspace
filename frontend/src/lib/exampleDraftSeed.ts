import { HTTP_METHODS } from '@/lib/constants'
import { parseFormBody } from '@/lib/parseCurl'
import { REDACTED_HEADER_VALUE, normalizeHeaderKey } from '@/lib/headerDedupe'
import { matchPathTemplate } from '@/lib/historyRestore'
import { restoreMaskedBodyFields } from '@/lib/scenarioRunRedaction'
import type { DraftSeedDefaults } from '@/lib/store'
import type { RequestHeader } from '@/types/request'
import type { HttpMethod, QueryParamRow } from '@/types/endpoint'
import type { EndpointExample } from '@/types/example'
import type { ExecutionResponse } from '@/types/execution'

/** Tab id for an Example's own tab — distinct from its endpoint's tab (whose id is the
 *  endpoint id), so opening an Example never touches the endpoint tab's draft. */
export function exampleTabId(exampleId: string): string {
  return `example:${exampleId}`
}

/** A stored map value as row text — `null` → empty, objects/arrays → their JSON. */
export function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

/** Query params from the example's own `request_query_params`, else the query string
 *  of its `request_url` (a Postman-imported example keeps its query only there). */
function exampleQueryParams(example: EndpointExample): QueryParamRow[] | null {
  if (example.request_query_params) {
    return Object.entries(example.request_query_params).filter(([, value]) => value !== REDACTED_HEADER_VALUE).map(([key, value]) => ({
      key,
      value: stringifyValue(value),
      enabled: true,
    }))
  }
  const qIndex = example.request_url?.indexOf('?') ?? -1
  if (example.request_url && qIndex !== -1) {
    const qs = example.request_url.slice(qIndex + 1)
    // A masked credential (an API key saved from History or Save as Example) is a
    // placeholder, not a value — the endpoint's auth supplies the real one.
    return parseFormBody(qs)
      .filter((p) => p.key && p.value !== REDACTED_HEADER_VALUE)
      .map((p) => ({ key: p.key, value: p.value, enabled: true }))
  }
  return null
}

/**
 * The `:name` values the example was captured with, read from its `request_url` by the
 * same tail-anchored match History's Load into Run uses — the URL's front is a host, a Base
 * URL path (`/api`) or a `{{base_url}}` template the endpoint path never contains, and every
 * `{{variable}}` in the endpoint path matches anything. A URL that doesn't match yields
 * nothing, and a captured value that is itself a `{{variable}}`, a masked `[redacted]` or an
 * unresolved `:name` (a Postman template) is skipped — the endpoint's own value stays.
 */
function examplePathParams(endpointPath: string, requestUrl: string | null): Map<string, string> {
  const matched = requestUrl ? matchPathTemplate(endpointPath, requestUrl.split(/[?#]/)[0], (t) => t, { anyVariable: true }) : null
  return new Map(Object.entries(matched ?? {}).filter(([, value]) =>
    !value.includes('{{') && value !== REDACTED_HEADER_VALUE && !value.startsWith(':')))
}

/** The example's body in the text shape the endpoint's body mode stores: a JSON object
 *  for Form (buildDraftSeedPatch parses it into rows), `a=b` pairs for urlencoded, pretty
 *  JSON for raw. */
function exampleBody(body: Record<string, unknown>, bodyMode: DraftSeedDefaults['bodyMode']): string {
  if (bodyMode === 'urlencoded') {
    return Object.entries(body)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(stringifyValue(value))}`)
      .join('&')
  }
  return JSON.stringify(body, null, 2)
}

/** The endpoint's own saved body as top-level fields — a JSON object, or `a=b` pairs for a
 *  urlencoded one — to take a masked credential's value back from; `null` when it has neither. */
export function savedBodyFields(body: string | null | undefined, bodyMode: string | null | undefined): Record<string, unknown> | null {
  if (!body?.trim()) return null
  if (bodyMode === 'urlencoded') {
    return Object.fromEntries(parseFormBody(body).filter((p) => p.key).map((p) => [p.key, p.value]))
  }
  try {
    const parsed: unknown = JSON.parse(body)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** The endpoint's own enabled header row of this name — what a header masked as `[redacted]` in a
 *  shared copy (Cookie, `X-Session-Key`, a hand-typed token header) takes back, like a masked body
 *  field takes the endpoint's value (UX-request-header-masking-gap). */
export function endpointHeaderNamed(
  headers: { key: string; value: string; enabled?: boolean }[] | null | undefined,
  key: string,
): { key: string; value: string } | undefined {
  const name = normalizeHeaderKey(key)
  return (headers ?? []).find(
    (h) => h.enabled !== false && h.key.trim() && h.value !== REDACTED_HEADER_VALUE && normalizeHeaderKey(h.key) === name,
  )
}

/** An Example's request headers as rows: a header masked as `[redacted]` takes the endpoint's own row
 *  of that name; with none, a header the auth or a project default adds is left out (Send adds it
 *  again) and any other keeps the `[redacted]` placeholder, so Send stops with a note naming it. */
function exampleHeaderRows(
  recorded: Record<string, unknown>,
  endpointHeaders: RequestHeader[],
  injectedHeaderKeys: string[],
): RequestHeader[] {
  const rows: RequestHeader[] = []
  for (const [key, raw] of Object.entries(recorded)) {
    const value = stringifyValue(raw)
    if (value === REDACTED_HEADER_VALUE) {
      const own = endpointHeaderNamed(endpointHeaders, key)
      if (own) rows.push({ id: crypto.randomUUID(), key: own.key, value: own.value, enabled: true })
      else if (!injectedHeaderKeys.some((k) => normalizeHeaderKey(k) === normalizeHeaderKey(key))) {
        rows.push({ id: crypto.randomUUID(), key, value, enabled: true })
      }
      continue
    }
    rows.push({ id: crypto.randomUUID(), key, value, enabled: true })
  }
  return rows
}

/** The response an Example was saved with, in the shape a Send leaves in the execution store, so its own
 *  tab opens with it like a History tab does; `null` for an example saved without a status code. The status
 *  line says `Saved` where a Send says the server's reason phrase, until a Send of the tab replaces it. The
 *  example keeps no duration, so `saved` tells the response view to show no time. */
export function exampleSavedResponse(example: EndpointExample): ExecutionResponse | null {
  if (example.response_status_code == null) return null
  const body = example.response_body !== null ? JSON.stringify(example.response_body) : (example.response_body_text ?? '')
  return { status: example.response_status_code, statusText: 'Saved', headers: example.response_headers ?? {}, body, durationMs: 0, saved: true }
}

/**
 * The draft an Example's tab opens with: the endpoint's own seed (its path, auth and body
 * mode — so base URL, variables and auth resolve exactly as on the endpoint tab) with the
 * example's method, query params, headers, body and captured path-param values laid over it.
 *
 * Example tabs never go "unsaved", so editing the example itself (Edit Example) reseeds an
 * open tab and replaces any scratch edits made in it.
 *
 * The example's stored `request_url` is deliberately not used as the URL: depending on
 * where the example came from it is a fully resolved absolute URL (Save as Example from
 * History) or a raw Postman template, and either would bypass the project's Base URL. Only
 * its query string and its `:name` segment values are read from it.
 */
export function buildExampleDraftSeed(
  endpointSeed: DraftSeedDefaults,
  example: EndpointExample,
  /** Headers the endpoint's auth and the project's default headers add on Send. */
  injectedHeaderKeys: string[] = [],
): DraftSeedDefaults {
  const method = example.request_method?.toUpperCase()
  const queryParams = exampleQueryParams(example) ?? endpointSeed.queryParams ?? []
  const path = endpointSeed.url.split('?')[0]
  const capturedPathParams = examplePathParams(path, example.request_url)
  // The example body must pin a body mode that sends it unchanged. Send reads Form/
  // urlencoded rows, so a body they can't hold (a list at the top level) goes out as Raw.
  // An endpoint that never saved a body has no mode at all, and Send would then read
  // empty Form rows and drop the body entirely.
  const exampleBodyValue: unknown = example.request_body
  const fitsRows = exampleBodyValue != null && typeof exampleBodyValue === 'object' && !Array.isArray(exampleBodyValue)
  const bodyMode = exampleBodyValue == null
    ? endpointSeed.bodyMode
    : !fitsRows ? 'raw' : endpointSeed.bodyMode === 'urlencoded' ? 'urlencoded' : 'form'
  const qs = queryParams
    .filter((p) => p.enabled && p.key.trim())
    .map((p) => `${p.key.trim()}=${p.value}`)
    .join('&')

  return {
    ...endpointSeed,
    method: method && HTTP_METHODS.includes(method as HttpMethod) ? (method as HttpMethod) : endpointSeed.method,
    url: qs ? `${path}?${qs}` : path,
    queryParams,
    // Only keys the endpoint path has — a captured value never adds a path-param row.
    pathParams: endpointSeed.pathParams && Object.fromEntries(Object.entries(endpointSeed.pathParams).map(([key, value]) => [
      key,
      capturedPathParams.get(key) ?? value,
    ])),
    // A header masked when the example was saved (`[redacted]`: Authorization, Cookie, a credential-named
    // header) takes the endpoint's own row of that name back; none, and the auth or a default header
    // supplies it on Send, or the placeholder stays and Send's note names it.
    headers: example.request_headers
      ? exampleHeaderRows(example.request_headers, endpointSeed.headers ?? [], injectedHeaderKeys)
      : endpointSeed.headers,
    // A credential masked when the example was saved (`[redacted]`, HIST-MASK-REQ) takes the
    // endpoint's own value back — its `{{password}}` — so Send doesn't send the placeholder.
    body: example.request_body != null
      ? exampleBody(
          fitsRows
            ? restoreMaskedBodyFields(example.request_body, savedBodyFields(endpointSeed.body, endpointSeed.bodyMode))
            : example.request_body,
          bodyMode,
        )
      : '',
    bodyMode,
    // The example's own version, not the endpoint's — lets syncDraftFromServer reseed this
    // tab when the example itself is edited, and never on an endpoint change.
    updatedAt: example.updated_at,
  }
}
