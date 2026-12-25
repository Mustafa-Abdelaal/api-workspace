import { effectiveBaseUrlTemplate, interpolate } from '@/lib/interpolation'
import { isDynamicVariable } from '@/lib/dynamicVariables'
import { combineBaseAndPath, appendQueryParams } from '@/lib/urlUtils'
import { resolveRequestAuthHeaders, resolveRequestAuthQueryParams } from '@/lib/authInjector'
import type { AuthConfig } from '@/lib/authInjector'
import { dedupeProjectDefaultHeaders, setHeader, normalizeHeaderKey } from '@/lib/headerDedupe'
import { referencedVariableValues, secretVariableValues } from '@/lib/scenarioRunRedaction'
import type { SecretKeyTest } from '@/lib/secretVariables'
import { applyPathParams, extractPathParamKeys, extractUrlTokens } from '@/lib/urlTokens'
import type { EndpointAuthType } from '@/types/endpoint'
import type { ExecutionFile, ExecutionPart, ExecutionRequest } from '@/types/execution'
import type { MultipartRow } from '@/types/request'
import { getPickedFile } from '@/lib/multipartFiles'
import { binaryContentType, sentMultipartRows } from '@/lib/multipartBody'
import type { ProjectDefaultHeader } from '@/types/project'

const UNRESOLVED_VAR_RE = /\{\{([^}]+)}}/g

function collectUnresolvedKeys(value: string, unresolved: Set<string>): void {
  for (const match of value.matchAll(UNRESOLVED_VAR_RE)) {
    unresolved.add(match[1].trim())
  }
}

/** The `{{key}}`s in `templates` whose winning value across `scopes` (index 0 wins) is the empty
 *  string — for request parts the caller interpolates itself, such as the Params tab's values. */
export function emptyVariableKeys(templates: string[], scopes: Array<Record<string, string>>): string[] {
  const variables = Object.assign({}, ...[...scopes].reverse()) as Record<string, string>
  const empty = new Set<string>()
  for (const template of templates) collectEmptyKeys(template, variables, empty)
  return Array.from(empty)
}

/** Adds each `{{key}}` in a raw template whose winning value is the empty string — defined,
 *  so it isn't unresolved, but sent as nothing (`/api//books`, UX-variable-empty-resolves-green). */
function collectEmptyKeys(template: string, variables: Record<string, string>, empty: Set<string>): void {
  for (const match of template.matchAll(UNRESOLVED_VAR_RE)) {
    const key = match[1].trim()
    // A built-in name is never sent empty, whatever a saved variable of that name holds.
    if (isDynamicVariable(key)) continue
    if (Object.prototype.hasOwnProperty.call(variables, key) && variables[key] === '') empty.add(key)
  }
}

export interface BuildExecutionRequestInput {
  method: string
  /** Raw, un-interpolated URL — a full URL or a base-relative path. */
  url: string
  /** Values for `url`'s Postman-style `:name` path params (`/cart/:cart`), keyed by name.
   * Substituted before interpolation, so a value can itself be a `{{variable}}`; a `:name`
   * left without a non-empty value is reported in `unresolvedKeys` as `:name`. */
  pathParams?: Record<string, string | null> | null
  /** Raw, un-interpolated request body, already stringified by the caller (e.g. a
   * scenario step's JSON `body` field, or the request builder's form-row-to-JSON
   * conversion) — `null` when the method carries no body or the body is empty. */
  rawBody: string | null
  /** An x-www-form-urlencoded body's enabled rows, un-interpolated, used instead of `rawBody`
   * when given. Each key and value is interpolated (and checked for unresolved `{{variables}}`)
   * before it is percent-encoded — encoding first would turn `{{user}}` into
   * `%7B%7Buser%7D%7D`, which neither interpolation nor the unresolved check can see. */
  urlencodedRows?: Array<{ key: string; value: string }> | null
  /** A Form-data body's rows, un-interpolated, used instead of `rawBody` and `urlencodedRows` when given:
   * the request carries them as `multipart` parts (a Text part's key and value are interpolated like
   * any field) and the sender, not a Content-Type header, sets the boundary. */
  multipartRows?: MultipartRow[] | null
  /** A Binary body's row, used instead of every other body when given: the request names its file as
   * `binary`, and the file's own type is the Content-Type unless a header in `explicitHeaders` sets one. */
  binaryRow?: MultipartRow | null
  /** Explicit header rows in authoring order, already filtered to enabled + non-blank
   * keys by the caller. An array rather than a `Record` so two entries differing only
   * in case (e.g. an endpoint's own `Content-Type` and a project default's
   * `content-type`) don't collide before the case-safe `setHeader` merge below runs. */
  explicitHeaders: Array<{ key: string; value: string }>
  /** Scope chain, highest priority first — passed straight through to `interpolate()`
   * and flattened (last-wins) for the auth resolvers below. */
  scopes: Array<Record<string, string>>
  authType?: EndpointAuthType | null
  authConfig?: AuthConfig | null
  /** Project's default auth type/config, used to resolve `authType: 'inherit'`. */
  projectDefaultAuthType?: EndpointAuthType | null
  projectDefaultAuthConfig?: AuthConfig | null
  projectDefaultHeaders: ProjectDefaultHeader[]
  /** Project-default header ids explicitly disabled for this one draft/tab. Only the
   * single-request builder has this concept — Workflow steps apply every non-colliding
   * default. */
  disabledProjectHeaderIds?: string[]
  /** Base URL a scheme-less `url` combines against. */
  baseUrl: string
  /** When true, `baseUrl` (and any `baseUrl` variable across `scopes`) is never combined
   * with `url` at all — the request URL is sent exactly as typed. Set by the URL bar's
   * Base URL toggle for a one-off request against a different host (docs/handbook). */
  baseUrlDisabled?: boolean
  /** Endpoint-defined extra query params, already interpolated by the caller — only the
   * single-request builder has this concept (a Workflow step's URL already carries any
   * query string it needs). */
  extraQueryParams?: Record<string, string>
  /** Content-Type applied when a non-empty body carries no explicit Content-Type header
   * of its own. Defaults to `'application/json'` — pass `'application/x-www-form-urlencoded'`
   * when `rawBody` was serialized as `key=value&...` rather than JSON. */
  defaultContentType?: string
  /** Which variable names are secrets (`useSecretKeyTest`); the name guess when omitted. */
  isSecretKey?: SecretKeyTest
}

export interface BuiltExecutionRequest {
  request: ExecutionRequest
  /** Every `{{key}}` (and, for the URL, bare `{pathParam}`) still present after
   * interpolation. Callers that pre-flight-block a run on this (the Workflow real run
   * and its dry-pass simulation) use it; callers that don't (Send blocks on the final
   * URL only, via `describeUnresolvedUrl`; a step's own dry run doesn't block at all)
   * simply ignore the field. */
  unresolvedKeys: string[]
  /** Every `{{key}}` in the URL, Base URL, headers or body that is defined but empty, so it
   *  was sent as an empty string. Send warns about these and never blocks on them (Postman
   *  sends empty values too). Auth fields are left out: an empty token is what Login Token
   *  Automation and OAuth 2.0 fetch before Send. */
  emptyKeys: string[]
  /** The values the body's credential-named variables (`{{password}}`, `{{apiKey}}`) were sent
   *  as — masked, with its credential fields, in the copy shared History and Examples store
   *  (`redactSharedRequestBody`, HIST-MASK-REQ). */
  bodySecretValues: string[]
  /** The values the URL's credential-named variables (`{{password}}`, `{{apiKey}}`) were sent
   *  as — masked in the on-screen called-URL line (SEC-03). */
  urlSecretValues: string[]
  /** Every variable the URL, a path parameter or the Base URL used, by name, with the value it was
   *  sent as — so the called-URL line can mask one switched to Secret after the Send (SEC-03). */
  urlVariableValues: Record<string, string>
  /** The values the headers' credential-named variables were sent as — masked in the copied bug report. */
  headerSecretValues: string[]
  /** `urlVariableValues` for the headers and the body. */
  headerBodyVariableValues: Record<string, string>
}

/**
 * Builds the exact outbound request (method/url/headers/body) any of Postboy's request
 * builders would dispatch, given a scope chain and an endpoint/step's own auth + header
 * + body inputs — the single implementation of auth-vs-header precedence, Content-Type
 * defaulting, header case-safe de-duplication, base-URL resolution, and unresolved-token
 * collection shared by the single-request builder (`useExecuteRequest.ts`), the Workflow
 * real-run and pre-flight-simulation builder (`useRunScenarioSuite.ts`), and the Workflow
 * step dry-run builder (`ScenarioSuiteEditView.tsx`) — previously four independent
 * reimplementations that disagreed on auth-vs-project-default-header precedence,
 * Content-Type precedence, and header de-duplication (2026-08-17 audit §2.0/§9 Q1,
 * F-A4/F-A8/F-B4/F-H1/F-H2/F-H4). Pure — no network I/O, no React.
 */
export function buildExecutionRequest(input: BuildExecutionRequestInput): BuiltExecutionRequest {
  const {
    method,
    url,
    pathParams,
    rawBody,
    urlencodedRows,
    multipartRows,
    binaryRow,
    explicitHeaders,
    scopes,
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    projectDefaultHeaders,
    disabledProjectHeaderIds = [],
    baseUrl,
    baseUrlDisabled = false,
    extraQueryParams,
    defaultContentType = 'application/json',
    isSecretKey,
  } = input

  // Flattened once here (rather than accepted as a separate parameter) so it can never
  // drift out of sync with `scopes` — index 0 wins, matching `interpolate()`'s own
  // first-match-wins convention, achieved by spreading in reverse order.
  const flatVariableMap = Object.assign({}, ...[...scopes].reverse()) as Record<string, string>

  const unresolved = new Set<string>()
  const empty = new Set<string>()
  const headers: Record<string, string> = {}

  const hasExplicitAuthHeader = explicitHeaders.some((h) => normalizeHeaderKey(h.key) === 'authorization')
  const authHeaders = resolveRequestAuthHeaders(
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    hasExplicitAuthHeader,
    flatVariableMap,
  )
  for (const [key, value] of Object.entries(authHeaders)) {
    collectUnresolvedKeys(value, unresolved)
    setHeader(headers, key, value)
  }
  // Keys the injected auth header(s) already claimed — a project default of the same key
  // (e.g. a literal `Authorization` default, easy to add by accident from a copied fetch
  // request) must not silently overwrite them below; auth wins, the least-surprising
  // precedence (2026-08-17 audit F-A4).
  const authHeaderKeys = new Set(Object.keys(authHeaders).map((k) => normalizeHeaderKey(k)))

  let body: string | null
  let multipart: ExecutionPart[] | undefined
  let binary: ExecutionFile | undefined
  // A picked Binary file's own type: it beats a project default Content-Type (every new project is
  // seeded with `application/json`), and only a header on the request itself replaces it.
  let binaryFileType = ''
  if (binaryRow) {
    body = null
    const file = getPickedFile(binaryRow.id)
    binary = { fileId: binaryRow.id, fileName: file?.name ?? binaryRow.fileName ?? '', size: file?.size ?? binaryRow.fileSize ?? 0 }
    binaryFileType = binaryContentType(file, [])
    if (binaryFileType) setHeader(headers, 'Content-Type', binaryFileType)
  } else if (multipartRows) {
    body = null
    multipart = sentMultipartRows(multipartRows).map((row): ExecutionPart => {
      collectEmptyKeys(row.key, flatVariableMap, empty)
      const name = interpolate(row.key, scopes)
      collectUnresolvedKeys(name, unresolved)
      if (row.kind === 'file') {
        const file = getPickedFile(row.id)
        return { name, kind: 'file', fileId: row.id, fileName: file?.name ?? row.fileName ?? '', size: file?.size ?? row.fileSize ?? 0 }
      }
      collectEmptyKeys(row.value, flatVariableMap, empty)
      const value = interpolate(row.value, scopes)
      collectUnresolvedKeys(value, unresolved)
      return { name, kind: 'text', value }
    })
  } else if (urlencodedRows && urlencodedRows.length > 0) {
    body = urlencodedRows.map((row) => {
      collectEmptyKeys(row.key, flatVariableMap, empty)
      collectEmptyKeys(row.value, flatVariableMap, empty)
      const key = interpolate(row.key, scopes)
      const value = interpolate(row.value, scopes)
      collectUnresolvedKeys(key, unresolved)
      collectUnresolvedKeys(value, unresolved)
      return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`
    }).join('&')
  } else {
    if (rawBody) collectEmptyKeys(rawBody, flatVariableMap, empty)
    body = rawBody ? interpolate(rawBody, scopes) : null
    if (body) collectUnresolvedKeys(body, unresolved)
  }
  if (body) setHeader(headers, 'Content-Type', defaultContentType)
  const bodyTemplates = multipartRows
    ? sentMultipartRows(multipartRows).flatMap((row) => (row.kind === 'text' ? [row.key, row.value] : [row.key]))
    : urlencodedRows && urlencodedRows.length > 0
      ? urlencodedRows.flatMap((row) => [row.key, row.value])
      : rawBody ? [rawBody] : []
  const bodySecretValues = secretVariableValues(bodyTemplates, (key) =>
    Object.prototype.hasOwnProperty.call(flatVariableMap, key) ? flatVariableMap[key] : null, isSecretKey)

  // Explicit header keys (any state) suppress matching project defaults. Dedup first so
  // a duplicate project-default row (Phase 6.2 P0-2) can't put the same header key on
  // the wire twice.
  const explicitHeaderKeys = new Set(explicitHeaders.map((h) => normalizeHeaderKey(h.key)))
  for (const ph of dedupeProjectDefaultHeaders(projectDefaultHeaders)) {
    if (disabledProjectHeaderIds.includes(ph.id)) continue
    const key = ph.key.trim()
    const normalizedKey = normalizeHeaderKey(key)
    if (binaryFileType && normalizedKey === 'content-type') continue
    if (key &&!explicitHeaderKeys.has(normalizedKey) && !authHeaderKeys.has(normalizedKey)) {
      collectEmptyKeys(ph.value, flatVariableMap, empty)
      const value = interpolate(ph.value, scopes)
      collectUnresolvedKeys(value, unresolved)
      setHeader(headers, key, value)
    }
  }

  // The caller's own explicit headers apply last, so they win over both the
  // Content-Type default and any project default of the same name — case-safe so a
  // header differing only by case from an earlier write replaces it rather than
  // surviving as a second key that later merges into one comma-joined wire value
  // (audit F-H1).
  for (const h of explicitHeaders) {
    collectEmptyKeys(h.value, flatVariableMap, empty)
    const interpolated = interpolate(h.value, scopes)
    collectUnresolvedKeys(interpolated, unresolved)
    setHeader(headers, h.key.trim(), interpolated)
  }
  // The boundary is the sender's to write: a Content-Type typed, imported or defaulted (usually
  // without a boundary) would make the body unreadable, so none goes out with a Form-data body.
  if (multipart) {
    for (const key of Object.keys(headers)) {
      if (normalizeHeaderKey(key) === 'content-type') delete headers[key]
    }
  }

  const urlWithPathParams = applyPathParams(url, pathParams)
  for (const key of extractPathParamKeys(urlWithPathParams)) {
    unresolved.add(`:${key}`)
  }
  collectEmptyKeys(urlWithPathParams, flatVariableMap, empty)
  const rawUrl = interpolate(urlWithPathParams, scopes)
  collectUnresolvedKeys(rawUrl, unresolved)
  // A bare `{pathParam}` (single-brace, Postman/Swagger-style) is never touched by
  // `interpolate()` (which only recognizes `{{var}}`) — collected separately so it
  // doesn't reach dispatch untouched (2026-08-17 audit §2.5, finding 3). Uses the
  // `{token}`-bracketed form (not the bare name) so it reads distinctly from a
  // `{{var}}`-style entry in the same unresolved-keys list.
  for (const token of extractUrlTokens(rawUrl).pathParams) {
    unresolved.add(`{${token}}`)
  }
  // `baseUrlDisabled` skips the Base URL lookup (`effectiveBaseUrlTemplate`) entirely, not just the `baseUrl`
  // argument below — that function also falls back to a scope's own `baseUrl` variable,
  // which passing an empty `baseUrl` string alone wouldn't suppress.
  const baseTemplate = baseUrlDisabled ? '' : effectiveBaseUrlTemplate(baseUrl, scopes)
  const effectiveBase = baseTemplate ? interpolate(baseTemplate, scopes) : ''
  const isAbsoluteUrl = /^https?:\/\//.test(rawUrl)
  // Only the Base URL template actually combined with the path can send an empty value.
  if (baseTemplate && !isAbsoluteUrl) collectEmptyKeys(baseTemplate, flatVariableMap, empty)
  let resolvedUrl = effectiveBase && !isAbsoluteUrl
    ? combineBaseAndPath(effectiveBase, rawUrl)
    : rawUrl

  if (extraQueryParams) {
    resolvedUrl = appendQueryParams(resolvedUrl, extraQueryParams)
  }

  // Query-param API key auth (e.g. `?api_key=...`) — the one auth shape a header can't
  // express (2026-08-17 audit F-A3).
  const authQueryParams = resolveRequestAuthQueryParams(
    authType,
    authConfig,
    projectDefaultAuthType,
    projectDefaultAuthConfig,
    flatVariableMap,
  )
  for (const value of Object.values(authQueryParams)) {
    collectUnresolvedKeys(value, unresolved)
  }
  resolvedUrl = appendQueryParams(resolvedUrl, authQueryParams)

  const urlSecretTemplates = [url, ...Object.values(pathParams ?? {}).map((v) => String(v ?? '')), baseTemplate]
  const lookupUrlVariable = (key: string) =>
    Object.prototype.hasOwnProperty.call(flatVariableMap, key) ? flatVariableMap[key] : null
  const urlSecretValues = secretVariableValues(urlSecretTemplates, lookupUrlVariable, isSecretKey)
  const urlVariableValues = referencedVariableValues(urlSecretTemplates, lookupUrlVariable)

  // For the copied bug report: a Secret variable sent in a header with an ordinary name, and what the
  // headers and body used, so one switched to Secret after the Send is masked then.
  const headerTemplates = [
    ...explicitHeaders.map((h) => h.value),
    ...projectDefaultHeaders.filter((h) => !disabledProjectHeaderIds.includes(h.id)).map((h) => h.value),
  ]
  const headerSecretValues = secretVariableValues(headerTemplates, lookupUrlVariable, isSecretKey)
  const headerBodyVariableValues = referencedVariableValues([...headerTemplates, ...bodyTemplates], lookupUrlVariable)

  return {
    request: { method, url: resolvedUrl, headers, body, ...(multipart ? { multipart } : {}), ...(binary ? { binary } : {}) },
    unresolvedKeys: Array.from(unresolved),
    emptyKeys: Array.from(empty),
    bodySecretValues,
    urlSecretValues,
    urlVariableValues,
    headerSecretValues,
    headerBodyVariableValues,
  }
}
