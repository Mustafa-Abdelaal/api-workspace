import { openingBody, openingBodyMode, serializeFormRowsToJson, serializeUrlencodedRowsToBody, defaultBodyMode } from '@/lib/serializeBody'
import { getParamsBasePath } from '@/lib/urlUtils'
import { pickPathParams } from '@/lib/urlTokens'
import type {
  Endpoint,
  EndpointAuthType,
  EndpointBodyMode,
  EndpointHeaderRow,
  HttpMethod,
  QueryParamRow,
} from '@/types/endpoint'
import { migrateAuthConfig, type AuthConfig } from '@/lib/authInjector'
import type { FormBodyRow, MultipartRow, RequestDraft } from '@/types/request'
import { serializeBinaryBody, serializeMultipartRows } from '@/lib/multipartBody'
import type { Field } from '@/types/field'
import type { ChainRule, EndpointChainRule } from '@/types/chain'
import { chainRulesToPayload, normalizeChainRules } from '@/lib/chainRules'
import { effectiveWaitSeconds } from '@/lib/waitTime'
import { teamFormRows } from '@/lib/contractSampleRows'

/**
 * The full set of endpoint-owned fields a manual Save persists in one shot — the
 * same shape `useSaveEndpointDraft`'s mutation payload is built from. Used as the
 * comparison unit for both the tab's dirty state and its unsaved-changes tooltip.
 */
export interface EndpointFormState {
  method: HttpMethod
  path: string
  pathParams: Record<string, string>
  queryParams: QueryParamRow[]
  headers: EndpointHeaderRow[]
  authType: EndpointAuthType
  authConfig: AuthConfig | null
  body: string
  bodyMode: EndpointBodyMode
  chainRules: EndpointChainRule[]
  waitSeconds: number | null
}

export interface EndpointDraftPieces {
  draft?: RequestDraft
  queryParamDraft?: QueryParamRow[]
  pathParamDraft?: Record<string, string>
  authDraft?: { authType: EndpointAuthType; config: AuthConfig }
  bodyMode?: EndpointBodyMode
  formRows?: FormBodyRow[]
  urlencodedRows?: FormBodyRow[]
  multipartRows?: MultipartRow[]
  chainRules?: ChainRule[]
  /** A source-managed endpoint (ADR 038 §1): its method, path and query keys belong to sync, so
   *  what the tab shows for them is sent but never saved (F24-RUN). */
  sourceManaged?: boolean
}

/** The query rows Save writes for a source-managed endpoint: the saved rows' keys and order,
 *  with each row's value and on/off taken from the tab's row of the same key (the nth row of a
 *  key matches the nth saved one). A key the tab added, renamed or removed changes nothing:
 *  query keys are source layer and are only tried in Send (ADR 038 §2, F24-RUN). */
function teamQueryParams(saved: QueryParamRow[], draft: QueryParamRow[]): QueryParamRow[] {
  const pool = [...draft]
  return saved.map((row) => {
    const i = pool.findIndex((d) => d.key === row.key)
    if (i === -1) return row
    const [match] = pool.splice(i, 1)
    return { key: row.key, value: match.value, enabled: match.enabled }
  })
}

// `none`/`inherit` never carry a config. Otherwise routes through the same
// `migrateAuthConfig` the AuthPanel draft is always seeded with (it fills legacy
// `tokenVariable`-style fields into their modern `token`-style equivalents) — run on
// *both* the current and saved side here, so a freshly-seeded, untouched draft's
// migrated-but-otherwise-empty config (`{type:'bearer'}`) compares equal to the
// endpoint's own raw, unmigrated `auth_config` (often literally `null`) instead of
// registering as a spurious diff the moment a tab opens.
function normalizeAuthConfig(authType: EndpointAuthType, config: AuthConfig | null): AuthConfig | null {
  if (authType === 'none' || authType === 'inherit') return null
  const withType = config ? { ...config, type: authType as AuthConfig['type'] } : null
  return migrateAuthConfig(withType, authType as AuthConfig['type'])
}

/**
 * "What Save would actually submit right now" — the single source of truth for the
 * mutation payload (see `useSaveEndpointDraft`) and for the current side of the
 * dirty diff below, so the two can never silently disagree. Mirrors
 * `useSaveEndpointDraft`'s payload construction exactly: each draft piece left
 * `undefined` falls back to the endpoint's own persisted value, and Form/Urlencoded
 * mode always re-derives `body` from its live rows (never from the endpoint's
 * possibly-stale persisted body string) once a draft has been seeded.
 */
export function buildCurrentFormState(endpoint: Endpoint, pieces: EndpointDraftPieces): EndpointFormState {
  const { draft, queryParamDraft, pathParamDraft, authDraft, bodyMode, formRows, urlencodedRows, multipartRows, chainRules, sourceManaged } = pieces

  const authType = authDraft?.authType ?? endpoint.auth_type
  const authConfig = normalizeAuthConfig(authType, authDraft?.config ?? endpoint.auth_config)

  const effectiveMode: EndpointBodyMode = bodyMode ?? openingBodyMode(endpoint.body_mode, endpoint.body) ?? 'form'
  const body = effectiveMode === 'urlencoded'
    ? serializeUrlencodedRowsToBody(urlencodedRows ?? [])
    : effectiveMode === 'multipart'
      // The rows as saved: a File row's key and file name, never the file.
      ? serializeMultipartRows(multipartRows ?? [])
      : effectiveMode === 'binary'
      ? serializeBinaryBody(multipartRows ?? [])
      : effectiveMode === 'form'
      // A source-managed endpoint's untouched contract samples are sent, not saved (ADR 038 §4).
      ? serializeFormRowsToJson(teamFormRows(formRows ?? []))
      : (draft?.body ?? endpoint.body ?? '')

  // A source-managed endpoint keeps sync's method and path: the tab's own are sent, not saved.
  const path = sourceManaged ? endpoint.path : getParamsBasePath(draft?.url ?? endpoint.path)
  const toRow = ({ key, value, enabled }: QueryParamRow) => ({ key: key ?? '', value: value ?? '', enabled: enabled ?? true })
  const queryParams = (queryParamDraft ?? endpoint.query_params ?? []).map(toRow)

  return {
    method: sourceManaged ? endpoint.method : draft?.method ?? endpoint.method,
    path,
    pathParams: pickPathParams(path, pathParamDraft ?? endpoint.path_params) ?? {},
    queryParams: sourceManaged ? teamQueryParams((endpoint.query_params ?? []).map(toRow), queryParams) : queryParams,
    headers: (draft?.headers ?? endpoint.headers ?? []).map(({ key, value, enabled }) => ({ key: key ?? '', value: value ?? '', enabled: enabled ?? true })),
    authType,
    authConfig,
    body,
    bodyMode: effectiveMode,
    chainRules: chainRules ? chainRulesToPayload(chainRules) : normalizeChainRules(endpoint.chain_rules),
    waitSeconds: effectiveWaitSeconds(draft?.waitSeconds, endpoint.wait_seconds),
  }
}

/** The body a Form that opens empty on an endpoint linked to a request schema (DTO) holds: one row per
 *  schema field with its default (`setBodyMode`'s seeding), as Form writes it. */
export function schemaSeedBody(fields: Field[]): string {
  return serializeFormRowsToJson(fields.map((f) => ({ id: f.id, key: f.name, value: f.default_value ?? '', enabled: true })))
}

/** The seed body to pass as the saved side, or `undefined` while the tab's rows send no body (none yet, or all
 *  switched off / keyless): a body-less tab equals the endpoint's empty saved body, and Save writes exactly that. */
export function schemaSeedBaseline(fields: Field[], formRows: FormBodyRow[] | undefined): string | undefined {
  return formRows && serializeFormRowsToJson(formRows) ? schemaSeedBody(fields) : undefined
}

/** "What's currently persisted on the server," read directly off the endpoint —
 *  the reference/baseline side of the dirty diff. It reflects the endpoint's own
 *  columns verbatim, except a body saved as Raw that the tab opened in Form
 *  (`openingBodyMode`): that baseline is the body as Form writes it, so opening it isn't
 *  an unsaved change — while a tab the user switched back to Raw compares verbatim, so
 *  saving from Raw isn't one either. An endpoint that saved no body opens its Form filled from its
 *  request schema; `seedBody` (`schemaSeedBody`, given once the tab's rows hold that fill) is then the
 *  body it opens with, so opening a new endpoint isn't an unsaved change either. */
export function savedFormStateFromEndpoint(endpoint: Endpoint, currentBodyMode?: EndpointBodyMode, seedBody?: string): EndpointFormState {
  const authConfig = normalizeAuthConfig(endpoint.auth_type, endpoint.auth_config)
  // A tab already on Raw compares verbatim, unless Raw is where the saved body opens (the rows can't hold it).
  const opened = currentBodyMode !== 'raw' || openingBodyMode(endpoint.body_mode, endpoint.body) === 'raw'
  return {
    method: endpoint.method,
    path: endpoint.path,
    pathParams: pickPathParams(endpoint.path, endpoint.path_params) ?? {},
    queryParams: (endpoint.query_params ?? []).map(({ key, value, enabled }) => ({ key: key ?? '', value: value ?? '', enabled: enabled ?? true })),
    headers: (endpoint.headers ?? []).map(({ key, value, enabled }) => ({ key: key ?? '', value: value ?? '', enabled: enabled ?? true })),
    authType: endpoint.auth_type,
    authConfig,
    body: opened ? (endpoint.body ? openingBody(endpoint.body_mode, endpoint.body) : seedBody ?? '') : endpoint.body ?? '',
    bodyMode: (opened ? openingBodyMode(endpoint.body_mode, endpoint.body) : endpoint.body_mode) ?? 'form',
    chainRules: normalizeChainRules(endpoint.chain_rules),
    waitSeconds: endpoint.wait_seconds ?? null,
  }
}

export interface DraftFieldChange {
  field: string
  label: string
  before: string
  after: string
}

// Deliberately does *not* filter out a blank-key row — an added-but-not-yet-typed
// row is exactly what makes `headers`/`queryParams` differ from the saved side in
// the first place (an empty row still isn't in `endpoint.headers`), so dropping it
// here made "before"/"after" collapse to the same "(none)" string on both sides —
// the tooltip looked like nothing had changed for the one case that made the dot
// light up to begin with (found live-testing the hover tooltip).
function describeHeaders(rows: EndpointHeaderRow[]): string {
  if (rows.length === 0) return '(none)'
  return rows.map((r) => `${r.enabled ? '' : '(off) '}${r.key.trim() || '(unnamed)'}: ${r.value}`).join(', ')
}

function describeQueryParams(rows: QueryParamRow[]): string {
  if (rows.length === 0) return '(none)'
  return rows.map((r) => `${r.enabled ? '' : '(off) '}${r.key.trim() || '(unnamed)'}=${r.value}`).join('&')
}

function describePathParams(values: Record<string, string>): string {
  const entries = Object.entries(values)
  if (entries.length === 0) return '(none)'
  return entries.map(([k, v]) => `${k}=${v}`).join(', ')
}

const AUTH_LABELS: Record<EndpointAuthType, string> = {
  inherit: 'Inherit from Project',
  none: 'No Auth',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}

function describeAuth(type: EndpointAuthType, config: AuthConfig | null): string {
  if (type === 'inherit' || type === 'none') return AUTH_LABELS[type]
  const detail = config?.token
    ? ` (${config.token})`
    : config?.username
      ? ` (${config.username})`
      : type === 'oauth2' && config?.token_url
        ? ` (${config.token_url})`
        : ''
  return `${AUTH_LABELS[type]}${detail}`
}

function describeChainRules(rules: EndpointChainRule[]): string {
  if (rules.length === 0) return '(none)'
  return rules.map((r) => `${r.json_path} → ${r.variable_key} (${r.scope})`).join(', ')
}

function describeBody(body: string, mode: EndpointBodyMode): string {
  if (!body.trim()) return '(empty)'
  const oneLine = body.replace(/\s+/g, ' ').trim()
  const truncated = oneLine.length > 80 ? `${oneLine.slice(0, 80)}…` : oneLine
  return `[${mode}] ${truncated}`
}

/**
 * Returns true when the current and saved bodies are semantically equal.
 * - If bodyMode differs, returns false (mode change is a real change).
 * - If body strings are exactly equal, returns true (fast path).
 * - Only in Form mode, and only when the saved body survives the rows
 *   (i.e. `defaultBodyMode(saved.body) === 'form'`): parses both as JSON
 *   and compares the parsed values. Returns false if either side is empty
 *   or fails to parse.
 * - Otherwise (Raw, Urlencoded, or a Form body that doesn't survive rows):
 *   falls back to exact text comparison.
 */
function sameBody(current: EndpointFormState, saved: EndpointFormState): boolean {
  if (current.bodyMode !== saved.bodyMode) return false
  if (current.body === saved.body) return true
  if (current.bodyMode !== 'form') return false
  // Only compare semantically when the saved body can be represented exactly
  // in Form mode (survivesRows). Otherwise fall back to exact text comparison.
  if (defaultBodyMode(saved.body) !== 'form') return false
  if (!current.body.trim() || !saved.body.trim()) return false
  try {
    const currentParsed: unknown = JSON.parse(current.body)
    const savedParsed: unknown = JSON.parse(saved.body)
    return JSON.stringify(currentParsed) === JSON.stringify(savedParsed)
  } catch {
    return false
  }
}

/** Diffs two `EndpointFormState`s field-by-field, in Save-payload order — the single
 *  engine behind both the unsaved-changes dot (`changes.length > 0`) and its hover
 *  tooltip (the returned list, rendered as-is). */
export function diffEndpointFormState(current: EndpointFormState, saved: EndpointFormState): DraftFieldChange[] {
  const changes: DraftFieldChange[] = []

  if (current.method !== saved.method) {
    changes.push({ field: 'method', label: 'Method', before: saved.method, after: current.method })
  }
  if (current.path !== saved.path) {
    changes.push({ field: 'path', label: 'Path', before: saved.path, after: current.path })
  }
  if (JSON.stringify(current.pathParams) !== JSON.stringify(saved.pathParams)) {
    changes.push({
      field: 'pathParams',
      label: 'Path Params',
      before: describePathParams(saved.pathParams),
      after: describePathParams(current.pathParams),
    })
  }
  if (JSON.stringify(current.queryParams) !== JSON.stringify(saved.queryParams)) {
    changes.push({
      field: 'queryParams',
      label: 'Query Params',
      before: describeQueryParams(saved.queryParams),
      after: describeQueryParams(current.queryParams),
    })
  }
  if (JSON.stringify(current.headers) !== JSON.stringify(saved.headers)) {
    changes.push({
      field: 'headers',
      label: 'Headers',
      before: describeHeaders(saved.headers),
      after: describeHeaders(current.headers),
    })
  }
  if (current.authType !== saved.authType || JSON.stringify(current.authConfig) !== JSON.stringify(saved.authConfig)) {
    changes.push({
      field: 'auth',
      label: 'Auth',
      before: describeAuth(saved.authType, saved.authConfig),
      after: describeAuth(current.authType, current.authConfig),
    })
  }
  if (!sameBody(current, saved)) {
    changes.push({
      field: 'body',
      label: 'Body',
      before: describeBody(saved.body, saved.bodyMode),
      after: describeBody(current.body, current.bodyMode),
    })
  }
  if (JSON.stringify(current.chainRules) !== JSON.stringify(saved.chainRules)) {
    changes.push({
      field: 'chainRules',
      label: 'Extractions',
      before: describeChainRules(saved.chainRules),
      after: describeChainRules(current.chainRules),
    })
  }

  if (current.waitSeconds !== saved.waitSeconds) {
    const describeWait = (seconds: number | null) => (seconds === null ? '(default)' : `${seconds} seconds`)
    changes.push({ field: 'waitSeconds', label: 'Wait up to', before: describeWait(saved.waitSeconds), after: describeWait(current.waitSeconds) })
  }

  return changes
}
