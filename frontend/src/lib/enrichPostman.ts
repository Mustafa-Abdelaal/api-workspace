import { importCollectionVariables } from '@/lib/importPostman'
import { listEndpoints, updateEndpoint } from '@/features/endpoints/api'
import { createExample, listExamples, updateExample } from '@/features/examples/api'
import { looksSecretLike, normalizeHeaderKey, redactSharedRequest, redactSharedResponseHeaders, REDACTED_HEADER_VALUE } from '@/lib/headerDedupe'
import { redactSharedRequestBody, redactSharedResponseBody, sentCredentialValues } from '@/lib/scenarioRunRedaction'
import { authInjectionKeys } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { defaultBodyMode } from '@/lib/serializeBody'
import type { ImportPlan, ImportPlanEndpoint, ImportPlanExample } from '@/lib/importPostman'
import type { Endpoint, EndpointAuthType, EndpointBodyMode, EndpointHeaderRow, QueryParamRow, UpdateEndpointPayload } from '@/types/endpoint'
import type { CreateExamplePayload } from '@/types/example'

/**
 * "Enrich synced endpoints" (ADR 038 §6): importing a Postman collection into a project with an
 * integration pairs each Postman request with a synced endpoint and writes only the team layer
 * (examples, values, descriptions). It never creates an endpoint and never writes the contract.
 */

/** The synced endpoint a Postman request could be paired with, as the preview lists it. */
export interface EnrichCandidate {
  id: string
  name: string
  method: string
  path: string
  /** The endpoint already has Team notes, which a request's description would replace. */
  hasNotes: boolean
}

export type EnrichMatch =
  /** One endpoint fits; `remembered` when an earlier import of this collection already paired them. */
  | { kind: 'matched'; planId: string; endpoint: EnrichCandidate; remembered: boolean }
  /** Several endpoints fit about equally: the user picks one (or none). */
  | { kind: 'ambiguous'; planId: string; candidates: EnrichCandidate[] }
  /** Nothing fits; the request is skipped, never created as a manual copy. */
  | { kind: 'unmatched'; planId: string }

/** How much a literal in a position where the other side has a slot counts against a candidate. */
const SLOT_PENALTY = 0.25
/** Scores closer than this are a tie. Smaller than the penalty, so a parameter against a parameter beats a parameter against a word. */
const TIE_WINDOW = SLOT_PENALTY / 2
/** The server's limit on an endpoint's notes. */
const MAX_NOTES_LENGTH = 10000
const MAX_PICK_CANDIDATES = 8

interface Segment {
  slot: boolean
  text: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i

/** A Postman path segment: a slot (`:id`, `{{var}}`, `{id}`, digits, a UUID or ULID) or a literal, compared
 *  case-insensitively with `-` and `_` alike. */
function postmanSegment(raw: string): Segment {
  const slot = raw.startsWith(':') || raw.includes('{{') || /^\{.+\}$/.test(raw) || /^\d+$/.test(raw) || UUID.test(raw) || ULID.test(raw)
  return { slot, text: raw.toLowerCase().replace(/_/g, '-') }
}

/** A synced endpoint's path segment: a `{}` or `{name}` slot, else a literal. */
function endpointSegment(raw: string): Segment {
  return { slot: raw.includes('{'), text: raw.toLowerCase().replace(/_/g, '-') }
}

/** Whether `{{name}}` in a leading position is the collection's own host or base URL, which the endpoint's path never has. */
function isUrlVariable(name: string, plan: ImportPlan): boolean {
  const value = plan.collectionVariables.find((v) => v.key === name)?.value
  return (value?.includes('://') ?? false) || /(url|host|domain|server)$/i.test(name)
}

/** The Postman request's path segments: no protocol, host, query string or leading base-URL variable. */
function postmanSegments(matchPath: string, plan: ImportPlan): Segment[] {
  const path = matchPath.replace(/[?#].*$/, '').replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '')
  const parts = path.split('/').filter((part) => part !== '')
  const first = parts[0]?.match(/^\{\{(.+)\}\}$/)
  if (first && isUrlVariable(first[1].trim(), plan)) parts.shift()
  return parts.map(postmanSegment)
}

function candidateSegments(endpoint: Endpoint): Segment[] {
  const path = endpoint.source ? endpoint.source.key.replace(/^\S+\s+/, '') : endpoint.path
  return path.split('/').filter((part) => part !== '').map(endpointSegment)
}

/**
 * Right-aligned score of a Postman path against a synced endpoint's path, or `null` when it can't be
 * the same endpoint: a literal mismatch disqualifies, a literal Postman prefix the endpoint lacks
 * disqualifies, and the endpoint's own extra leading segments (tenant, `/api`, `/v1`) are allowed.
 */
function scorePath(postman: Segment[], candidate: Segment[]): number | null {
  let score = 0
  let i = postman.length - 1
  let j = candidate.length - 1
  for (; i >= 0 && j >= 0; i--, j--) {
    const p = postman[i]
    const c = candidate[j]
    if (p.slot && c.slot) continue
    if (p.slot || c.slot) score -= SLOT_PENALTY
    else if (p.text === c.text) score += 1
    else return null
  }
  for (; i >= 0; i--) if (!postman[i].slot) return null
  return score > 0 ? score : null
}

function toCandidate(endpoint: Endpoint): EnrichCandidate {
  return { id: endpoint.id, name: endpoint.name ?? endpoint.path, method: endpoint.method, path: endpoint.path, hasNotes: !!endpoint.notes?.trim() }
}

/**
 * Pairs every planned Postman request with a synced endpoint of the project: the one an earlier import
 * remembered, else by method and path (unique top score wins; near-ties go to the user).
 */
export function matchPostmanRequests(plan: ImportPlan, endpoints: Endpoint[]): EnrichMatch[] {
  const synced = endpoints.filter((e) => e.source !== null && e.source.removed_at === null)
  const segmentsOf = new Map(synced.map((e) => [e.id, candidateSegments(e)]))

  return plan.endpoints.map((planned): EnrichMatch => {
    const postman = postmanSegments(planned.matchPath, plan)
    const scored = synced
      .filter((e) => e.method === planned.method)
      .map((e) => ({ endpoint: e, score: scorePath(postman, segmentsOf.get(e.id) ?? []) }))
      .filter((s): s is { endpoint: Endpoint; score: number } => s.score !== null)
      .sort((a, b) => b.score - a.score)

    // An earlier import's pairing wins, while the endpoint still has the same method and a path that fits.
    const remembered = scored.find((s) => s.endpoint.postman_item_id === planned.postmanItemId)
    if (remembered) return { kind: 'matched', planId: planned._id, endpoint: toCandidate(remembered.endpoint), remembered: true }

    if (scored.length === 0) return { kind: 'unmatched', planId: planned._id }
    const contenders = scored.filter((s) => s.score > scored[0].score - TIE_WINDOW)
    if (contenders.length === 1) return { kind: 'matched', planId: planned._id, endpoint: toCandidate(contenders[0].endpoint), remembered: false }
    return { kind: 'ambiguous', planId: planned._id, candidates: contenders.slice(0, MAX_PICK_CANDIDATES).map((s) => toCandidate(s.endpoint)) }
  })
}

/** Whether a query param or body field is named like a credential (`api_key`, `password`, `session_token`). */
function isCredentialName(key: string): boolean {
  // `keyword` is a search param, not a key: the shared heuristic matches "key" inside it.
  return looksSecretLike(key.replace(/keyword/gi, ''))
}

/** The planned body without credential-named fields (top level and nested), so a Postman file's password
 *  or key never lands on a shared endpoint; `removed` counts them. A body that isn't JSON or urlencoded is left whole. */
export function withoutCredentialFields(
  planned: Pick<ImportPlanEndpoint, 'body' | 'bodyMode'>,
): { body: string | null; bodyMode: EndpointBodyMode | null; removed: number } {
  if (!planned.body) return { body: planned.body, bodyMode: planned.bodyMode, removed: 0 }
  let removed = 0
  if (planned.bodyMode === 'urlencoded') {
    const pairs = parseUrlencoded(planned.body)
    const kept = pairs.filter(([key]) => !isCredentialName(key))
    removed = pairs.length - kept.length
    const body = kept.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')
    return { body: body || null, bodyMode: body ? planned.bodyMode : null, removed }
  }
  const object = parseObject(planned.body)
  if (!object) return { body: planned.body, bodyMode: planned.bodyMode, removed: 0 }
  const strip = (value: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(value).flatMap(([key, child]): Array<[string, unknown]> => {
        if (isCredentialName(key)) {
          removed++
          return []
        }
        return [[key, child !== null && typeof child === 'object' && !Array.isArray(child) ? strip(child as Record<string, unknown>) : child]]
      }),
    )
  const kept = strip(object)
  if (removed === 0) return { body: planned.body, bodyMode: planned.bodyMode, removed }
  return Object.keys(kept).length === 0
    ? { body: null, bodyMode: null, removed }
    : { body: JSON.stringify(kept, null, 2), bodyMode: planned.bodyMode, removed }
}

/** Whether a header row carries a credential: `Authorization`, `Cookie`, or a name that looks like one.
 *  An explicit one on a synced endpoint would override the auth every member's requests inject. */
function isCredentialHeader(key: string): boolean {
  const name = normalizeHeaderKey(key)
  return name === 'authorization' || name === 'proxy-authorization' || name === 'cookie' || isCredentialName(name)
}

export interface NotBroughtOver {
  what: string
  names: string[]
}

/** What the enrich import does not carry from the paired requests, with the requests it applies to. */
export function notBroughtOver(plan: ImportPlan, planIds: string[]): NotBroughtOver[] {
  const paired = plan.endpoints.filter((p) => planIds.includes(p._id))
  const groups: NotBroughtOver[] = [
    { what: "request auth", names: paired.filter((p) => p.authType !== 'inherit').map((p) => p.name) },
    { what: "path-variable values", names: paired.filter((p) => p.pathParams !== null).map((p) => p.name) },
  ]
  return groups.filter((g) => g.names.length > 0)
}

/** What an enrich writes onto one endpoint, for the preview's per-request counts. */
export function enrichCounts(planned: ImportPlanEndpoint): { examples: number; values: number; notes: number; rules: number } {
  const bodyKeys = planned.body ? (parseObject(planned.body) ? Object.keys(parseObject(planned.body)!).length : 1) : 0
  return {
    examples: planned.examples.length,
    values: (planned.queryParams?.filter((q) => !isCredentialName(q.key)).length ?? 0) + (planned.headers?.filter((h) => !isCredentialHeader(h.key)).length ?? 0) + bodyKeys,
    notes: (planned.description ? 1 : 0) + Object.keys(planned.fieldNotes).length,
    rules: planned.chainRules?.length ?? 0,
  }
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Rows keyed by `keyOf`: an incoming row replaces the saved one with the same key, the rest are added. */
function mergeRows<T extends { key: string }>(saved: T[] | null, incoming: T[], keyOf: (key: string) => string): T[] {
  const merged = [...(saved ?? [])]
  for (const row of incoming) {
    const at = merged.findIndex((m) => keyOf(m.key) === keyOf(row.key))
    if (at === -1) merged.push(row)
    else merged[at] = row
  }
  return merged
}

function parseUrlencoded(body: string): Array<[string, string]> {
  return body.split('&').filter(Boolean).map((pair) => {
    const eq = pair.indexOf('=')
    const decode = (text: string) => {
      try { return decodeURIComponent(text.replace(/\+/g, ' ')) } catch { return text }
    }
    return eq === -1 ? [decode(pair), ''] : [decode(pair.slice(0, eq)), decode(pair.slice(eq + 1))]
  })
}

/**
 * The saved body with the Postman request's fields written over it, field by field (a re-import's
 * latest value wins). A body that can't be merged without changing what it sends (text, a list, or one
 * mode against another) is kept as saved: `'kept'`.
 */
export function mergeBody(
  saved: { body: string | null; body_mode: EndpointBodyMode | null },
  planned: Pick<ImportPlanEndpoint, 'body' | 'bodyMode'>,
): { body: string; body_mode: EndpointBodyMode | null } | 'kept' | null {
  if (!planned.body) return null
  if (!saved.body?.trim()) return { body: planned.body, body_mode: planned.bodyMode }

  if (planned.bodyMode === 'urlencoded' && saved.body_mode === 'urlencoded') {
    const fields = new Map(parseUrlencoded(saved.body))
    for (const [key, value] of parseUrlencoded(planned.body)) fields.set(key, value)
    const body = [...fields].map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')
    return { body, body_mode: 'urlencoded' }
  }

  const savedObject = saved.body_mode === 'urlencoded' ? null : parseObject(saved.body)
  const plannedObject = planned.bodyMode === 'urlencoded' ? null : parseObject(planned.body)
  if (savedObject && plannedObject) {
    const body = JSON.stringify({ ...savedObject, ...plannedObject }, null, 2)
    // Form unless the rows can't hold it (Rule 14): the same choice every other path makes.
    return { body, body_mode: defaultBodyMode(body) }
  }
  return 'kept'
}

/** The query-string pairs of a URL (which may be relative or start with a `{{variable}}`). */
function queryPairs(url: string | null): Array<[string, string]> {
  const query = url?.split('?')[1]?.replace(/#.*$/, '')
  if (!query) return []
  return query.split('&').filter(Boolean).map((pair) => {
    const eq = pair.indexOf('=')
    return eq === -1 ? [pair, ''] : [pair.slice(0, eq), pair.slice(eq + 1)]
  })
}

/** Keys of a URL's query string that look like a credential, for `redactSharedRequest`. */
function credentialQueryKeys(url: string | null): string[] {
  return queryPairs(url).map(([key]) => key).filter((key) => key && looksSecretLike(key))
}

/** The values of those params, so a response that echoes one is masked too. */
function credentialQueryValues(url: string | null): string[] {
  return queryPairs(url).filter(([key, value]) => value && looksSecretLike(key)).map(([, value]) => value)
}

/** An example from the Postman file as it may be stored where every project member can read it: masked
 *  with the rules Save as Example uses (credential headers, credential body fields, credential query
 *  params and response headers), which an export would otherwise write out again. */
export function maskImportedExample(example: ImportPlanExample): CreateExamplePayload & { masked: boolean } {
  // The credentials the example's request sent, so a response that echoes one (a `next` link with the key) is masked too.
  const credentialKeys = { headers: [] as string[], query: credentialQueryKeys(example.requestUrl) }
  const shared = redactSharedRequest(
    { url: example.requestUrl ?? '', headers: example.requestHeaders ?? {} },
    credentialKeys,
  )
  const secrets = [
    ...sentCredentialValues({ method: example.requestMethod ?? 'GET', url: example.requestUrl ?? '', headers: example.requestHeaders ?? {}, body: null }, credentialKeys),
    ...credentialQueryValues(example.requestUrl),
    ...Object.entries(example.requestQueryParams ?? {}).filter(([key, value]) => value && looksSecretLike(key)).map(([, value]) => value),
  ]
  const requestBody = example.requestBody ? redactSharedRequestBody(JSON.stringify(example.requestBody), secrets) : null
  const responseBody = example.responseBody ? redactSharedResponseBody(JSON.stringify(example.responseBody), secrets) : null
  const responseText = example.responseBodyText ? redactSharedResponseBody(example.responseBodyText, secrets) : null
  const queryParams = example.requestQueryParams
    ? Object.fromEntries(Object.entries(example.requestQueryParams).map(([key, value]) => [key, looksSecretLike(key) ? REDACTED_HEADER_VALUE : value]))
    : null
  const requestHeaders = example.requestHeaders ? shared.headers : null
  const responseHeaders = example.responseHeaders ? redactSharedResponseHeaders(example.responseHeaders, []) : null

  const payload: CreateExamplePayload = {
    name: example.name,
    response_status_code: example.statusCode,
    request_method: example.requestMethod,
    request_url: example.requestUrl === null ? null : shared.url,
    request_headers: requestHeaders,
    request_query_params: queryParams,
    request_body: requestBody ? parseObject(requestBody) : null,
    response_headers: responseHeaders,
    response_body: responseBody ? parseObject(responseBody) : null,
    response_body_text: responseText,
  }
  const masked =
    JSON.stringify([requestHeaders, queryParams, requestBody, responseHeaders, responseBody, responseText, payload.request_url]).includes(REDACTED_HEADER_VALUE)
    && !JSON.stringify([example.requestHeaders, example.requestQueryParams, example.requestBody, example.responseHeaders, example.responseBody, example.responseBodyText, example.requestUrl]).includes(REDACTED_HEADER_VALUE)
  return { ...payload, masked }
}

/** A request the enrich import leaves out, and why. */
export interface LeftOutRequest {
  name: string
  method: string
  path: string
  reason: 'No match' | 'Pick a match: none chosen' | 'Unticked'
  /** The planned request's id, so the left-out step can rebuild its plan exactly. */
  planId: string
}

/** Every request the import will not enrich: no match, a near-tie nobody picked, a matched one unticked. */
export function leftOutRequests(
  plan: ImportPlan,
  matches: EnrichMatch[],
  picks: Record<string, string>,
  skipped: ReadonlySet<string>,
): LeftOutRequest[] {
  const planned = new Map(plan.endpoints.map((p) => [p._id, p]))
  return matches.flatMap((m): LeftOutRequest[] => {
    const p = planned.get(m.planId)
    if (!p) return []
    const reason =
      m.kind === 'unmatched' ? 'No match'
      : m.kind === 'ambiguous' ? ((picks[m.planId] ?? ENRICH_NO_PICK) === ENRICH_NO_PICK ? 'Pick a match: none chosen' : null)
      : skipped.has(m.planId) ? 'Unticked'
      : null
    return reason ? [{ name: p.name, method: p.method, path: p.matchPath, reason, planId: m.planId }] : []
  })
}

/** The value of the "Pick a match" choice that leaves a request out. */
export const ENRICH_NO_PICK = '__skip__'

export interface EnrichPair {
  planId: string
  endpointId: string
}

export interface EnrichResult {
  /** Endpoints that actually received something (a note, a value, a body or an example). */
  enrichedCount: number
  exampleCreatedCount: number
  exampleUpdatedCount: number
  /** Examples with a header, field or query value masked on the way in. */
  maskedExampleCount: number
  /** Credential header rows, query params and body fields (`Authorization`, `Cookie`, `api_key`, `password`…) left off the endpoints. */
  credentialCount: number
  /** Requests whose body could not be merged without changing what it sends; the saved body stayed. */
  keptBodyNames: string[]
  /** Requests whose endpoint failed to save, with the server's message; the rest went on. */
  failed: Array<{ name: string; message: string }>
  /** Collection variables added to the project's environments (names it already had are left alone). */
  collectionVariableCount: number
  collectionVariableFailedNames: string[]
}

type Progress = (label: string, done: number, total: number) => void

/** Writes each pair's examples, values, descriptions and the Postman item id onto the synced endpoint. */
export async function executeEnrich(
  plan: ImportPlan,
  pairs: EnrichPair[],
  projectId: string,
  onProgress?: Progress,
  /** The project's Default Auth, whose query param (an API key) is never written to an endpoint either. */
  projectDefaultAuth?: { type: EndpointAuthType | null; config: AuthConfig | null },
): Promise<EnrichResult> {
  const result: EnrichResult = {
    enrichedCount: 0,
    exampleCreatedCount: 0,
    exampleUpdatedCount: 0,
    maskedExampleCount: 0,
    credentialCount: 0,
    keptBodyNames: [],
    failed: [],
    collectionVariableCount: 0,
    collectionVariableFailedNames: [],
  }
  const endpoints = new Map((await listEndpoints(projectId)).map((e) => [e.id, e]))
  const plannedById = new Map(plan.endpoints.map((p) => [p._id, p]))

  for (const [index, pair] of pairs.entries()) {
    const planned = plannedById.get(pair.planId)
    const saved = endpoints.get(pair.endpointId)
    if (!planned || !saved) continue
    let saveFailed = false
    try {
      let received = false
      const payload: UpdateEndpointPayload = { postman_item_id: planned.postmanItemId }
      if (planned.description) {
        payload.notes = planned.description.slice(0, MAX_NOTES_LENGTH)
        received = true
      }
      if (Object.keys(planned.fieldNotes).length > 0) {
        payload.field_notes = { ...(saved.field_notes ?? {}), ...planned.fieldNotes }
        received = true
      }
      // A credential-named query param, or the one the auth injects (sent twice otherwise), stays off the endpoint.
      const authQuery = authInjectionKeys(saved.auth_type, saved.auth_config, projectDefaultAuth?.type, projectDefaultAuth?.config).query
      const queryRows = (planned.queryParams ?? []).filter((q) => !isCredentialName(q.key) && !authQuery.includes(q.key))
      result.credentialCount += (planned.queryParams?.length ?? 0) - queryRows.length
      if (queryRows.length > 0) {
        payload.query_params = mergeRows<QueryParamRow>(saved.query_params, queryRows, (k) => k)
        received = true
      }
      const headers = (planned.headers ?? []).filter((h) => !isCredentialHeader(h.key))
      result.credentialCount += (planned.headers?.length ?? 0) - headers.length
      if (headers.length > 0) {
        payload.headers = mergeRows<EndpointHeaderRow>(saved.headers, headers, (k) => k.trim().toLowerCase())
        received = true
      }
      const safeBody = withoutCredentialFields(planned)
      result.credentialCount += safeBody.removed
      const body = mergeBody(saved, safeBody)
      if (body === 'kept') result.keptBodyNames.push(planned.name)
      else if (body) {
        Object.assign(payload, body)
        received = true
      }
      // A test script's Extractions rules land on the endpoint: never replace one it already has for
      // the same variable, cap the total at the backend's max:50, drop the rest.
      const chainRules = planned.chainRules ?? []
      if (chainRules.length > 0) {
        const savedRules = saved.chain_rules ?? []
        const added = chainRules.filter((r) => !savedRules.some((s) => s.variable_key === r.variable_key))
        const toAdd = added.slice(0, Math.max(0, 50 - savedRules.length))
        if (toAdd.length > 0) {
          payload.chain_rules = [...savedRules, ...toAdd]
          received = true
        }
      }
      const updated = await updateEndpoint(saved.id, payload)
      // Kept current, so a second request paired to the same endpoint merges onto this one's result.
      const before = saved
      endpoints.set(saved.id, updated?.id ? updated : { ...saved, ...payload })

      if (planned.examples.length > 0) {
        const existing = await listExamples(saved.id)
        let order = existing.reduce((max, e) => Math.max(max, e.order + 1), 0)
        for (const example of planned.examples) {
          const { masked, ...fields } = maskImportedExample(example)
          // Only an example this same Postman request brought before is updated in place; a teammate's
          // example of the same name, another request's, and a generated "From contract" one are left alone.
          const mine = before.postman_item_id === planned.postmanItemId
            ? existing.find((e) => !e.generated && e.name === example.name)
            : undefined
          if (mine) {
            await updateExample(mine.id, fields)
            result.exampleUpdatedCount++
          } else {
            await createExample(saved.id, { ...fields, order: order++ })
            result.exampleCreatedCount++
          }
          received = true
          if (masked) result.maskedExampleCount++
        }
      }
      if (received) result.enrichedCount++
    } catch (err) {
      saveFailed = true
      result.failed.push({ name: planned.name, message: err instanceof Error ? err.message : 'Could not save' })
    }
    onProgress?.(
      `${saveFailed ? 'Could not save' : 'Enriched'} "${saved.name ?? saved.path}" from "${planned.name}"`,
      index + 1,
      pairs.length,
    )
  }

  // The collection's variables, as any collection import adds them: a name the project already has is never changed.
  if (pairs.length > 0 && plan.collectionVariables.length > 0) {
    const imported = await importCollectionVariables(projectId, plan.collectionVariables)
    result.collectionVariableCount = imported.created
    result.collectionVariableFailedNames = imported.failedNames
  }
  return result
}
