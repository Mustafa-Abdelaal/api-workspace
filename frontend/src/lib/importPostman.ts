import { ApiError } from '@/lib/api'
import { createProject, listProjects, updateProject } from '@/features/projects/api'
import { createFolder, listFolders } from '@/features/folders/api'
import { createEndpoint, listEndpoints, updateEndpoint } from '@/features/endpoints/api'
import { pickPathParams } from '@/lib/urlTokens'
import { createDTO } from '@/features/dtos/api'
import { createResource } from '@/features/resources/api'
import { createBatchFieldsForDTO, createBatchFieldsForResource } from '@/features/fields/api'
import { createExample } from '@/features/examples/api'
import { maskImportedExample, maskedExamplePayload } from '@/lib/maskImportedExample'
import {
  activateEnvironment,
  createEnvironment,
  createEnvironmentVariable,
  createGlobalVariable,
  deleteEnvironment,
  listEnvironments,
  listEnvironmentVariables,
  listGlobalVariables,
  listVariableOverrides,
  createVariableOverride,
  updateEnvironmentVariable,
  updateGlobalVariable,
  updateVariableOverride,
} from '@/features/variables/api'
import { createProjectVariable, listProjectVariables } from '@/features/variables/api'
import { parseVariableChips } from '@/features/request/components/variableChipParsing'
import { folderSiblingOrders } from './importFolderOrder'
import { fileBaseName, serializeMultipartRows } from '@/lib/multipartBody'
import type { MultipartRow } from '@/types/request'
import type { EndpointBodyMode, EndpointHeaderRow, HttpMethod, QueryParamRow } from '@/types/endpoint'
import type { FieldType } from '@/types/field'
import type { AuthConfig } from '@/lib/authInjector'
import type { EndpointChainRule } from '@/types/chain'
import { rulesFromPostmanScript } from '@/lib/postmanScriptRules'
import { DEFAULT_OAUTH2_TOKEN_VARIABLE } from '@/lib/oauth2'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import { isDynamicVariable } from '@/lib/dynamicVariables'
import type { FormBodyRow } from '@/types/request'
import { defaultBodyMode, parseJsonBodyToFormRows, serializeFormRowsToJson, serializeUrlencodedRowsToBody } from '@/lib/serializeBody'

/** The name of each member's private local environment, which no other environment may take (ADR 037 §3). */
const RESERVED_ENVIRONMENT_NAME = 'local'

/** Where an environment's host goes when Postman keeps it in `baseUrl`, which is reserved for the
 *  project's Base URL — the variable a Source Sync push fills too (UX-sync-no-base-url). */
const API_HOST_VARIABLE = 'apiHost'

// ── Postman raw shapes (parsed from unknown JSON) ─────────────────────────────

type PostmanDescription = string | { content?: string } | null

interface PostmanHeader {
  key: string
  value: string
  disabled?: boolean
  description?: PostmanDescription
}

interface PostmanUrlObj {
  raw?: string | null
  /** v2.1 writes the segments as strings or `{ type, value }` objects; some tools write a single string. */
  path?: Array<string | { type?: string; value?: string } | null> | string | null
  /** Values for the url's `:name` path segments (Postman's "Path Variables"). */
  variable?: Array<{ key?: string; value?: string | null; description?: PostmanDescription }>
  /** Postman's "Params" tab — when present, `raw` also carries them after a `?`. */
  query?: Array<{ key?: string | null; value?: string | null; disabled?: boolean; description?: PostmanDescription }>
}

interface PostmanBodyFormRow {
  key: string
  value?: string
  disabled?: boolean
  /** `'file'` for a form-data file field (its file is in `src`); `'text'` or absent otherwise. */
  type?: string
  /** A file field's path on the machine that exported the collection; a list when it holds several files. */
  src?: string | string[] | null
  description?: PostmanDescription
}

interface PostmanBody {
  mode: string
  raw?: string
  formdata?: PostmanBodyFormRow[]
  urlencoded?: PostmanBodyFormRow[]
  /** A `mode: 'file'` body's one file; only its base name comes over, never the path or bytes. */
  file?: { src?: string | null }
}

/** A pre-request (`prerequest`) or test (`test`) script on a request, folder or collection. */
interface PostmanEvent {
  listen?: string
  disabled?: boolean
  script?: { exec?: string[] | string } | null
}

interface PostmanAuthValue {
  key: string
  value?: string
}

interface PostmanAuth {
  type: string
  /** Present when `type === 'bearer'` — schema v2.1 shape is an array of {key,value}
   *  pairs with the token as the `key: 'token'` entry; schema v2.0.0 (older exports)
   *  instead uses a plain `{ token: string }` object. */
  bearer?: PostmanAuthValue[] | { token?: string }
  /** `username`/`password` entries (v2.1 array, or a v2.0.0 plain object). */
  basic?: PostmanAuthValue[] | { username?: string; password?: string }
  /** `key` (header/param name), `value` and `in` (`header` | `query`) entries. */
  apikey?: PostmanAuthValue[] | { key?: string; value?: string; in?: string }
  /** `grant_type`, `accessTokenUrl`, `clientId`, `clientSecret`, `scope`,
   *  `client_authentication` (`header` | `body`), `headerPrefix`, `tokenName`… entries. */
  oauth2?: PostmanAuthValue[] | Record<string, string | undefined>
}

interface PostmanResponse {
  name?: string
  code?: number
  body?: string | null
  /** The v2.1 schema also allows a string here (older exports), which carries no headers. */
  header?: PostmanHeader[] | string | null
  originalRequest?: PostmanRequest
}

function responseHeaders(response: PostmanResponse): PostmanHeader[] {
  return Array.isArray(response.header) ? response.header : []
}

interface PostmanRequest {
  method?: string
  header?: PostmanHeader[]
  url?: PostmanUrlObj | string
  body?: PostmanBody | null
  auth?: PostmanAuth | null
  description?: PostmanDescription
}

interface PostmanItem {
  /** Postman's own id for the item; absent in some exports (see `postmanItemKey`). */
  id?: string
  name?: string
  item?: PostmanItem[]
  request?: PostmanRequest
  response?: PostmanResponse[]
  /** Folder-level (itemGroup) auth — inherited by every descendant request that doesn't set its own. */
  auth?: PostmanAuth | null
  event?: PostmanEvent[]
  /** A folder's description (a request's lives on `request.description`). */
  description?: PostmanDescription
}

interface PostmanCollectionVar {
  key: string
  value?: string
  disabled?: boolean
}

interface PostmanCollection {
  info: { name: string; schema: string; description?: PostmanDescription }
  item: PostmanItem[]
  variable?: PostmanCollectionVar[]
  /** Collection-root auth — the fallback every folder/request inherits when it sets none of its own. */
  auth?: PostmanAuth | null
  event?: PostmanEvent[]
}

interface PostmanEnvValue {
  key: string
  value?: string
  enabled?: boolean
  /** `'secret'` for a value Postman masks; `'default'` (or absent) otherwise. */
  type?: string
}

/** An environment export, or a globals export (`_postman_variable_scope: 'globals'`), which has
 *  the same `values` array. */
interface PostmanEnvironment {
  name?: string
  values?: PostmanEnvValue[]
  _postman_variable_scope?: string
}

// ── ImportPlan intermediate representation ────────────────────────────────────

export interface ImportPlanFolder {
  _id: string
  name: string
  parentId: string | null
  depth: number
}

export interface ImportPlanField {
  name: string
  type: FieldType
}

export interface ImportPlanExample {
  name: string
  statusCode: number
  responseBody: Record<string, unknown> | null
  /** The response's headers (UX-examples-text-headers); a repeated name keeps its last value. */
  responseHeaders: Record<string, string> | null
  /** A body that isn't a JSON object (text, CSV, HTML, a top-level list), kept as written. */
  responseBodyText: string | null
  requestMethod: HttpMethod | null
  requestUrl: string | null
  requestHeaders: Record<string, string> | null
  requestQueryParams: Record<string, string> | null
  requestBody: Record<string, unknown> | null
}

export interface ImportPlanEndpoint {
  /** Stable id for this planned endpoint, scoped to one ImportPlan — lets the import
   *  preview's selection tree (ImportSelectionTree) track which endpoints are checked
   *  without relying on name/path, which aren't unique within a collection. */
  _id: string
  name: string
  method: HttpMethod
  path: string
  /** Every endpoint imports as 'inherit' (follow the Project's own default auth) unless
   *  Postman carried a genuinely distinct, endpoint-specific override: an explicit
   *  `{"type":"noauth"}` (the collection author deliberately opted this one request out
   *  of its ancestor's auth) or a Bearer/Basic/API Key block with a value worth
   *  preserving. Anything else we can't map 1:1 (OAuth, Digest, a literal API key, ...)
   *  also falls back to 'inherit' rather than silently becoming 'none' — see `changes`. */
  authType: 'inherit' | 'bearer' | 'basic' | 'api_key' | 'oauth2' | 'none'
  /** Set whenever `authType` is 'bearer'/'basic'/'api_key' — without it, `authInjector.ts`
   *  falls through to its no-config fallback and sends no credential at all (audit F-A8
   *  reachability note, F-O3). */
  authConfig: AuthConfig | null
  /** True when `authType`/`authConfig` came from the collection's own root auth (no
   *  request- or folder-level auth in between). A new project takes that root auth as its
   *  Default Auth, and these endpoints then import as 'inherit' (see `executeImport`). */
  inheritsCollectionAuth: boolean
  /** Query params the request's effective Postman API-key auth writes, so their values are masked in
   *  its Examples. Read before mapping: a literal key maps to no `authConfig` at all. */
  authQueryParams?: string[]
  description: string | null
  /** Postman's `url.query` rows, mapped onto the endpoint's own `query_params` — the path
   *  then carries no `?...` of its own. `null` when the url has no `query` array. */
  queryParams: QueryParamRow[] | null
  folderId: string | null
  dtoFields: ImportPlanField[]
  resourceFields: ImportPlanField[]
  examples: ImportPlanExample[]
  /** Item-level headers, mapped onto the endpoint's own persisted `headers` (F-H3) —
   *  previously only captured on examples, so a header required on every request
   *  (e.g. `X-Tenant-Id`) never made it onto the endpoint itself (audit F-O3). */
  headers: EndpointHeaderRow[] | null
  /** Postman's per-request Path Variables, mapped onto the endpoint's own `path_params` —
   *  `null` when the path has no `:name` segments. */
  pathParams: Record<string, string> | null
  /** Serialized form/urlencoded body, mapped onto the endpoint's own persisted `body` —
   *  previously only fed into `dtoFields` (schema only, no values), so an imported
   *  formdata/urlencoded body always landed with zero values, requiring a manual
   *  Postman-to-app copy-paste round trip (audit follow-up, 2026-09-14). `null` when
   *  the request has no formdata/urlencoded/raw body. */
  body: string | null
  bodyMode: EndpointBodyMode | null
  /** Extractions rules (ADR 034) from the request's test script, when it saves a response value into a
   *  variable (`rulesFromPostmanScript`). Absent or empty when it has none. */
  chainRules?: EndpointChainRule[]
  /** The Postman item's own id, else its folder path and name, so a re-import of the same collection
   *  recognises the request (`postmanItemKey`). Used by the "Enrich synced endpoints" import (ADR 038 §6). */
  postmanItemId: string
  /** The request's URL path as the collection wrote it, minus host and query: what the enrich import
   *  matches against a synced endpoint's path, before `path` is made relative to the Base URL. */
  matchPath: string
  /** Postman's descriptions of query params, headers and form-body fields, keyed `query:<key>`,
   *  `header:<key>` and `body:<key>` like an endpoint's `field_notes` (ADR 038 §3). */
  fieldNotes: Record<string, string>
}

export interface ImportPlanVariable {
  key: string
  value: string | null
  /** An environment file's Postman `secret` value — it becomes the importer's personal override
   *  for that environment (ADR 036), never a value the whole team reads. */
  secret?: boolean
}

/** One Postman environment file, in the order the files were chosen. */
export interface ImportPlanEnvironment {
  name: string
  variables: ImportPlanVariable[]
}

/** How a "What changes" entry affects what the import keeps (UX-import-silent-changes). */
export type ImportChangeGroup = 'dropped' | 'changed' | 'caveat'

/** One thing the import leaves out or imports differently from Postman, on one request, folder or
 *  the collection itself. The report groups entries by `group`, then by `what`. */
export interface ImportPlanChange {
  group: ImportChangeGroup
  /** What happens, worded the same for every request it happens to, e.g. "HEAD imports as GET". */
  what: string
  /** The request, folder or collection it happens to, with the fields involved when it names some. */
  subject: string
  /** The planned endpoint it belongs to, so the report follows the preview's selection. */
  endpointId: string | null
  /** The planned folder it belongs to, for a folder's own scripts or description. */
  folderId: string | null
}

export interface ImportPlan {
  /** `null` when only environment or globals files were chosen — the plan then has no folders,
   *  endpoints or collection variables. */
  collectionName: string | null
  /** The collection's `info.description` — a new project's Description. */
  collectionDescription: string | null
  folders: ImportPlanFolder[]
  endpoints: ImportPlanEndpoint[]
  collectionVariables: ImportPlanVariable[]
  /** Every environment file, matched by name in the destination project (ADR 032, Postman environments). */
  environments: ImportPlanEnvironment[]
  /** A globals file's variables — they go to the importing user's Global variables. */
  globalVariables: ImportPlanVariable[]
  baseUrl: string | null
  /** The collection-variable key `baseUrl` was detected from, e.g. `'baseUrl'` or `'base_url'` — `null` when
   *  derived from endpoint paths instead. Paths starting with `{{<key>}}` are imported relative to the base. The
   *  reserved `'baseUrl'` key is dropped from `collectionVariables`: its value becomes the literal `base_url`, or
   *  `apiHost`'s collection value when environment files set the host (see `hostVariable`). */
  baseUrlVariableKey: string | null
  /** The variable the Base URL follows when environment files set each environment's host
   *  (`baseUrl` is then `{{<hostVariable>}}…`), e.g. `'apiHost'` for Postman's reserved `baseUrl`.
   *  `null` when the Base URL is the collection's own. */
  hostVariable: string | null
  /** Everything the import drops or changes, per request, folder or collection — the preview's and
   *  the done screen's "What changes" report. */
  changes: ImportPlanChange[]
  /** The collection's root auth, when it maps onto an app auth type — becomes a new
   *  project's Default Auth. `null` for no root auth, `noauth`, or an unmappable type. */
  collectionAuth: { authType: 'bearer' | 'basic' | 'api_key' | 'oauth2'; authConfig: AuthConfig } | null
  /** Number of Postman folders nested at or beyond `FolderService::MAX_DEPTH` (20) that were
   *  flattened into their deepest allowed ancestor instead of being created as their own folder —
   *  without this, the sequential folder-creation loop in `executeImport` would 422 partway
   *  through on the backend's own depth cap, aborting the import with folders/endpoints already
   *  half-created (audit §5 P3, "Postman import recurses unboundedly over untrusted JSON"). */
  flattenedFolderCount: number
}

export interface ImportResult {
  /** `null` for an import of Global variables only, which belong to no project. */
  projectId: string | null
  folderCount: number
  endpointCount: number
  dtoCount: number
  resourceCount: number
  exampleCount: number
  variableCount: number
  /** Where the collection's own variables went: `'environments'` (every environment, with
   *  their values), or `'project'` for a project with no environment (project variables, which
   *  the Variables panel doesn't list). `null` when none were added. */
  collectionVariableTarget: 'environments' | 'project' | null
  /** Collection variables the server refused, or whose value couldn't be set in every
   *  environment. Like the placeholder step, this step never fails the import. */
  collectionVariableFailedNames: string[]
  /** The first endpoint created, in import order — lets the done view open something
   *  instead of landing on a selected project with nothing opened (2026-08-20 UX audit
   *  §19-5). `null` when the collection had no endpoints. */
  firstEndpointId: string | null
  /** Endpoints left out because the existing project already has one with the same name
   *  in the same folder path — always 0 unless `skipDuplicateEndpoints` was set. */
  skippedEndpointCount: number
  /** `{{name}}` placeholders the imported requests use that no variable declared yet, each
   *  added with no value to every environment (see `planPlaceholderNames`). */
  placeholderVariableCount: number
  /** Where those went: `'environments'`, or `'project'` for a project with no environment
   *  (project variables, which the Variables panel doesn't list). `null` when none were added. */
  placeholderVariableTarget: 'environments' | 'project' | null
  /** Placeholders that couldn't be declared because the server refused the key (e.g. one its
   *  collation treats as equal to another, `cafe`/`café`). The rest of the import has already
   *  been written, so this step never fails it. */
  placeholderFailedNames: string[]
  /** Every placeholder name, when the project's existing variables couldn't be read back — the
   *  import can't tell which of them already exist, so it declares none. Empty otherwise. */
  placeholderUncheckedNames: string[]
  /** Each environment file's environment, in file order: created, or an existing one matched by name. */
  environments: Array<{ id: string; name: string; created: boolean }>
  /** The first environment file's environment, selected for the importer. `null` without one. */
  selectedEnvironmentId: string | null
  /** The project's Base URL when it follows the environment files' host variable (`plan.hostVariable`),
   *  so each environment sends to its own host. `null` when the import didn't make it follow one. */
  baseUrlFollows: string | null
  /** An existing project's Base URL the import left alone although the environment files set their
   *  hosts (`''` when it was empty but couldn't be saved). `null` otherwise. */
  baseUrlKept: string | null
  /** Postman `secret` values saved as the importer's own per-environment overrides (ADR 036). */
  secretOverrideCount: number
  /** Secret values that couldn't be saved as overrides — each environment still has the key. */
  secretOverrideFailedNames: string[]
  /** Global variables a globals file added or filled in. */
  globalVariableCount: number
  /** Global variables the server refused, or all of them when the existing ones couldn't be read. */
  globalVariableFailedNames: string[]
  /** The "What changed" report for what was imported: the plan's changes, less the endpoints
   *  skipped as duplicates, plus collection auth copied onto requests in an existing project. */
  changes: ImportPlanChange[]
}

export type ImportProgressCallback = (label: string, done: number, total: number) => void

export type ImportDestination =
  | { mode: 'new'; name: string }
  | { mode: 'existing'; projectId: string }

// ── File-type detection ───────────────────────────────────────────────────────

export function detectFileType(parsed: unknown): 'collection' | 'environment' | 'globals' | 'unknown' {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'unknown'
  const obj = parsed as Record<string, unknown>
  // Accept any object with an `info` field and an `item` array — the two invariants
  // present in every Postman collection export regardless of schema version.
  if (obj.info && Array.isArray(obj.item)) return 'collection'
  // Fallback: schema string alone (older detection path)
  if (obj.info && typeof (obj.info as Record<string, unknown>).schema === 'string') {
    return 'collection'
  }
  // A globals export has the same `values` array as an environment; only its scope tells them apart.
  if (Array.isArray(obj.values)) return obj._postman_variable_scope === 'globals' ? 'globals' : 'environment'
  return 'unknown'
}

// ── Plan building ─────────────────────────────────────────────────────────────

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/** Any other method (HEAD, OPTIONS, …) imports as GET, and the report says so. */
function normalizeMethod(raw: string | undefined): HttpMethod {
  const m = (raw ?? 'GET').toUpperCase()
  return HTTP_METHODS.includes(m as HttpMethod) ? (m as HttpMethod) : 'GET'
}

/** A v2.1 url's path segments as plain strings (a segment is a string or a `{ type, value }` object;
 *  some tools write the whole path as one string). */
function urlPathSegments(url: PostmanUrlObj): string[] {
  const { path } = url
  if (typeof path === 'string') return path.split('/').filter((part) => part !== '')
  if (!Array.isArray(path)) return []
  return path.flatMap((part) => {
    const text = typeof part === 'string' ? part : (part?.value ?? '')
    return typeof text === 'string' && text !== '' ? [text] : []
  })
}

/** The url as the collection wrote it: `raw` when it holds anything (v2.1 writes `raw: ""` for a
 *  request with no URL typed, which is no path at all), else the `path` segments, else the root. */
function extractPath(url: PostmanUrlObj | string | undefined | null): string {
  if (!url) return '/'
  if (typeof url === 'string') return url.trim() === '' ? '/' : url
  if (typeof url.raw === 'string' && url.raw.trim() !== '') return url.raw
  const segments = urlPathSegments(url)
  return segments.length > 0 ? '/' + segments.join('/') : '/'
}

/** The endpoint's own path: `extractPath`, minus the `?...` that `raw` repeats when the url
 *  carries a `query` array (those rows become the endpoint's `query_params` instead). A path with
 *  nothing before the `?` is the root: the backend refuses an empty path ("The path field is required"). */
function extractEndpointPath(url: PostmanUrlObj | string | undefined | null): string {
  const path = extractPath(url)
  const withoutQuery = typeof url !== 'object' || url === null || !url.query ? path : path.slice(0, path.indexOf('?') === -1 ? undefined : path.indexOf('?'))
  return withoutQuery.trim() === '' ? '/' : withoutQuery
}

/** The request's URL path as the collection wrote it, for the enrich import's matching: Postman's own
 *  `url.path` segments when it has them (so a scheme-less raw URL doesn't keep its host as a word). */
function matchPathOf(url: PostmanUrlObj | string | undefined | null): string {
  if (typeof url === 'object' && url !== null) {
    const segments = urlPathSegments(url)
    if (segments.length > 0) return '/' + segments.join('/')
  }
  return extractEndpointPath(url)
}

function extractQueryParams(url: PostmanUrlObj | string | undefined): QueryParamRow[] | null {
  if (typeof url !== 'object' || !url.query) return null
  const rows = url.query
    .filter((q) => q.key)
    .map((q) => ({ key: q.key ?? '', value: q.value ?? '', enabled: !q.disabled }))
  return rows.length > 0 ? rows : null
}

/** A request's Postman Path Variables (`url.variable`), limited to the `:name` segments its
 *  path actually contains. */
function extractPathParams(url: PostmanUrlObj | string | undefined): Record<string, string> | null {
  const values: Record<string, string> = {}
  for (const variable of typeof url === 'object' ? (url.variable ?? []) : []) {
    if (variable.key) values[variable.key] = variable.value ?? ''
  }
  return pickPathParams(extractEndpointPath(url), values)
}

function extractDescription(description: PostmanRequest['description']): string | null {
  const text = typeof description === 'string' ? description : description?.content
  return text?.trim() ? text : null
}

function findCommonBaseUrl(paths: string[]): string | null {
  if (paths.length === 0) return null

  // Find common prefix among all paths
  let commonPrefix = paths[0]
  for (let i = 1; i < paths.length; i++) {
    let j = 0
    while (j < commonPrefix.length && j < paths[i].length && commonPrefix[j] === paths[i][j]) {
      j++
    }
    commonPrefix = commonPrefix.slice(0, j)
    // Find last complete path segment
    const lastSlash = commonPrefix.lastIndexOf('/')
    if (lastSlash > 0) {
      commonPrefix = commonPrefix.slice(0, lastSlash + 1)
    } else {
      commonPrefix = ''
    }
    if (!commonPrefix) break
  }

  if (!commonPrefix || commonPrefix === '/') return null

  // If common prefix is just the protocol (e.g., "https://"), there's no real common base
  if (commonPrefix === 'https://' || commonPrefix === 'http://') return null

  // Ensure it ends with / (needed for version segment detection regex)
  if (!commonPrefix.endsWith('/')) {
    commonPrefix += '/'
  }

  // Heuristic: if the common prefix ends with a version segment (e.g., /v1/, /v2/),
  // trim it back to the segment before the version, as versions typically belong to
  // the endpoint path, not the base URL
  const versionSegmentMatch = commonPrefix.match(/\/v\d+\/$/i)
  if (versionSegmentMatch) {
    // Parse the common prefix as a URL to properly handle the origin and pathname
    try {
      const parsed = new URL(commonPrefix)
      const pathSegments = parsed.pathname.split('/').filter(Boolean)
      // Remove the version segment (last one if it matches v\d+)
      if (pathSegments.length > 0 && /^v\d+$/i.test(pathSegments[pathSegments.length - 1])) {
        pathSegments.pop()
      }
      // Reconstruct: origin + remaining path segments
      commonPrefix = parsed.origin + '/' + pathSegments.join('/') + '/'
    } catch {
      // Fallback: simple string manipulation
      const segments = commonPrefix.split('/').filter(Boolean)
      if (segments.length > 0 && /^v\d+$/i.test(segments[segments.length - 1])) {
        segments.pop()
      }
      // Try to preserve the origin (first two segments after protocol: https:, host)
      // This is a best-effort fallback
      if (segments.length >= 2 && segments[0].endsWith(':')) {
        commonPrefix = segments[0] + '//' + segments[1] + '/' + segments.slice(2).join('/') + '/'
      } else {
        commonPrefix = '/' + segments.join('/') + '/'
      }
    }
  }

  return commonPrefix
}

function detectBaseUrlFromVariables(variables: ImportPlanVariable[]): { key: string; value: string } | null {
  // Look for common base URL variable names
  const baseUrlKeys = ['baseUrl', 'base_url', 'baseurl', 'host', 'apiUrl', 'api_url', 'apiurl']
  for (const v of variables) {
    // A templated `baseUrl` (e.g. `https://{{host}}/api`, as this app's own export writes a
    // templated project Base URL) is still the base URL — it just isn't parseable yet.
    if (isReservedBaseUrlKey(v.key) && v.value?.includes('{{')) {
      return { key: v.key, value: v.value }
    }
    if (baseUrlKeys.includes(v.key) && v.value) {
      // Validate it looks like a URL
      try {
        new URL(v.value)
        return { key: v.key, value: v.value }
      } catch {
        // Not a valid URL, continue
      }
    }
  }
  return null
}

function stripBaseUrlFromPath(path: string, baseUrl: string): string {
  // An absolute-URL path only loses the base URL itself — matching it against the base's
  // *pathname* would treat a pathless base (`https://api.example.com`, pathname `/`) as a
  // prefix of every path and turn `https://other.example.com/x` into `/https://...`.
  if (/^https?:\/\//i.test(path)) {
    if (!path.startsWith(baseUrl)) return path
    const stripped = path.slice(baseUrl.length)
    if (baseUrl.endsWith('/')) return '/' + stripped
    if (stripped === '') return '/'
    // Only at a segment boundary — `…/v1` is not a prefix of `…/v1users`.
    return stripped.startsWith('/') ? stripped : path
  }

  // Remove the base URL path portion from the path
  // baseUrl could be full URL like "https://api.example.com/v1" or just path like "/v1/"
  let basePath: string
  try {
    const parsed = new URL(baseUrl)
    basePath = parsed.pathname
  } catch {
    // Not a full URL, treat as path prefix
    basePath = baseUrl
  }

  // Normalize basePath to end with /
  if (basePath && !basePath.endsWith('/')) {
    basePath += '/'
  }

  // Normalize path to start with /
  const normalizedPath = path.startsWith('/') ? path : '/' + path

  // Check if path starts with basePath (case-sensitive)
  if (basePath && normalizedPath.startsWith(basePath)) {
    const stripped = normalizedPath.slice(basePath.length)
    return stripped.startsWith('/') ? stripped : '/' + stripped
  }

  // Also check if the full baseUrl (as string) is a prefix of the path
  // This handles cases where the path is the full URL (possibly with leading /)
  if (baseUrl) {
    // Check with leading slash (e.g., path="/https://api.example.com/v1/users", baseUrl="https://api.example.com/v1")
    if (normalizedPath.startsWith('/' + baseUrl)) {
      const stripped = normalizedPath.slice(('/' + baseUrl).length)
      return stripped.startsWith('/') ? stripped : '/' + stripped
    }
    // Check without leading slash
    if (normalizedPath.startsWith(baseUrl)) {
      const stripped = normalizedPath.slice(baseUrl.length)
      return stripped.startsWith('/') ? stripped : '/' + stripped
    }
  }

  // No match — return the original, un-normalized path. Returning `normalizedPath`
  // here would silently prepend '/' to an absolute-URL path that failed to strip,
  // corrupting it (e.g. "https://x.com/a" -> "/https://x.com/a").
  return path
}

// The leading `/api` prefix of a path the collection gave no resolvable base URL for, e.g.
// `{{base_url}}/api/users` -> `/users`. The collection variable carrying the base URL
// (`{{base_url}}`, `{{host}}`, ...) very often has no real value in the exported collection
// (it's filled in per machine), so `detectBaseUrlFromVariables`/`extractBaseUrlFromPaths`
// find nothing and every path would keep a literal, unresolved `{{base_url}}/api/users`.
// Stripping the prefix lets the project's Base URL be set once as `https://domain.com/api`
// with every path relative to it — so the stripped prefix is what *becomes* that Base URL.
// Hence the limits: `api` must be the first segment, introduced by at most one leading
// `{{variable}}` token (`{{base_url}}/api/x`, `{{baseUrl}}api/x` — Postman's shape when no
// slash was typed — `/api/x`, `api/x`), never deeper (`/docs/api`, `/v1/reports/api/x`); an
// absolute URL is never touched, since its host isn't the Base URL's. `api` is matched as a
// whole segment (`/apiKey` doesn't match). Returns `null` when the path has no such prefix,
// otherwise the variable token (`''` when none) and the path relative to the prefix.
function matchApiPrefix(path: string): { token: string; rest: string } | null {
  if (/^https?:\/\//i.test(path)) return null
  const match = /^(\{\{([^{}]*)}})?\/?api(?=\/|$)/i.exec(path)
  if (!match) return null
  const rest = path.slice(match[0].length)
  return { token: (match[2] ?? '').trim(), rest: rest.length > 0 ? rest : '/' }
}

// Applies `matchApiPrefix` to every path — only when no base URL was detected (a detected base
// already owns whatever precedes the path; stripping `/api` behind it would send `/users` to a
// host that serves `/api/users`), and only when the matched prefixes name one host token: two
// different `{{hostA}}/api`, `{{hostB}}/api` prefixes can't both become the one Base URL, so
// both keep their host.
// Returns the host token it stripped (`''` when the prefix had none), or `null` when it stripped nothing.
function stripApiPrefixes(endpoints: ImportPlanEndpoint[], skip: Set<string>): string | null {
  const matches = new Map<ImportPlanEndpoint, { token: string; rest: string }>()
  for (const ep of endpoints) {
    if (skip.has(ep._id)) continue
    const match = matchApiPrefix(ep.path)
    if (match) matches.set(ep, match)
  }
  const tokens = new Set([...matches.values()].map((m) => m.token).filter((t) => t !== ''))
  if (tokens.size > 1 || matches.size === 0) return null
  for (const [ep, match] of matches) ep.path = match.rest
  return [...tokens][0] ?? ''
}

/**
 * An environment file's variables, with `baseUrl` — reserved for the project's Base URL — moved to
 * `apiHost`, where the environment's own host can live. Left out when the file gives `apiHost` a
 * value of its own; an empty `apiHost` row gives way to it.
 */
function environmentFileVariables(values: PostmanEnvValue[] | undefined): ImportPlanVariable[] {
  const variables = enabledPostmanVariables(values)
  const isApiHost = (v: ImportPlanVariable) => v.key.trim() === API_HOST_VARIABLE
  const apiHostValued = variables.some((v) => isApiHost(v) && v.value)
  const hasBaseUrl = variables.some((v) => isReservedBaseUrlKey(v.key))
  return variables.flatMap((v) => {
    if (isReservedBaseUrlKey(v.key)) return apiHostValued ? [] : [{ ...v, key: API_HOST_VARIABLE }]
    return isApiHost(v) && !v.value && hasBaseUrl ? [] : [v]
  })
}

/**
 * The Base URL that follows the selected environment, when the requests reach their host through a
 * variable an environment file sets: `{{base_url}}` stays `{{base_url}}`, a reserved `{{baseUrl}}`
 * becomes `{{apiHost}}` (see `environmentFileVariables`), and `suffix` is what followed it (`/api`).
 * For `baseUrl`, only a file that set `baseUrl` itself counts (`setsBaseUrl`) — an `apiHost` a file
 * sets of its own may mean something else. `null` when no file sets the variable — the Base URL
 * then stays as detected.
 */
function environmentHostBaseUrl(
  hostKey: string,
  suffix: string,
  environments: ImportPlanEnvironment[],
  setsBaseUrl: boolean,
): { baseUrl: string; variable: string } | null {
  const reserved = isReservedBaseUrlKey(hostKey)
  const variable = reserved ? API_HOST_VARIABLE : hostKey.trim()
  const setsHost = reserved
    ? setsBaseUrl
    : environments.some((env) => env.variables.some((v) => v.key.trim() === variable && v.value))
  return setsHost ? { baseUrl: `{{${variable}}}${suffix}`, variable } : null
}

// Strips a leading `{{key}}` token, where `key` is the collection variable the base URL was
// detected from — Postman's own convention (`{{baseUrl}}/users`), and what this app's export
// writes. The rest is already relative to that base, so the other path heuristics below
// don't apply to it. Returns `null` when the path doesn't start with the token.
function stripBaseUrlVariablePrefix(path: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`^\\{\\{\\s*${escaped}\\s*}}`).exec(path)
  if (!match) return null
  const rest = path.slice(match[0].length)
  return rest.startsWith('/') ? rest : '/' + rest
}

function guardAgainstOverlap(path: string, baseUrl: string | null): string {
  if (!baseUrl) return path
  return stripBaseUrlFromPath(path, baseUrl)
}

function extractBaseUrlFromPaths(endpoints: ImportPlanEndpoint[]): string | null {
  // Extract full URLs from paths that look like absolute URLs
  const urls: string[] = []
  for (const ep of endpoints) {
    const path = ep.path
    // Check if path looks like an absolute URL
    if (path.startsWith('http://') || path.startsWith('https://')) {
      urls.push(path)
    }
  }

  // A "common" base requires at least two samples to compare — with only one
  // absolute-URL endpoint, findCommonBaseUrl's comparison loop never runs and
  // would otherwise return the endpoint's own full URL as its "base."
  if (urls.length < 2) return null

  // Find common base from full URLs
  const baseFromUrls = findCommonBaseUrl(urls)
  return baseFromUrls
}

function inferFieldType(value: unknown): FieldType {
  if (Array.isArray(value)) return 'array'
  if (value === null || value === undefined) return 'string'
  switch (typeof value) {
    case 'number': return Number.isInteger(value) ? 'integer' : 'number'
    case 'boolean': return 'boolean'
    case 'object': return 'object'
    default: return 'string'
  }
}

function extractDTOFields(body: PostmanBody | null | undefined): ImportPlanField[] {
  if (!body) return []

  if (body.mode === 'raw' && body.raw) {
    try {
      const parsed = JSON.parse(body.raw) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        // A field needs a name: the backend refuses a blank one (`{"": 1}`).
        return Object.entries(parsed as Record<string, unknown>).filter(([name]) => name.trim() !== '').map(([name, value]) => ({
          name,
          type: inferFieldType(value),
        }))
      }
    } catch {
      return []
    }
  }

  const rows =
    body.mode === 'formdata' ? (body.formdata ?? []) :
    body.mode === 'urlencoded' ? (body.urlencoded ?? []) :
    []

  // A field disabled on one particular Postman example is still part of the request's
  // contract — the DTO schema should include it either way (fixed alongside the
  // formdata/urlencoded value-loss bug below, 2026-09-14). A form-data file field is not:
  // it is a File row of the Form-data body, and a DTO field would describe it as a text value.
  return rows
    .filter((r) => r.key && !isFileRow(r))
    .map((r) => ({ name: r.key, type: 'string' as FieldType }))
}

function isFileRow(row: PostmanBodyFormRow): boolean {
  return row.type === 'file'
}

/** Whether a form-data body has a file field, so it imports as a Form-data body (`extractBody`). */
function isMultipartBody(body: PostmanBody | null | undefined): boolean {
  return body?.mode === 'formdata' && (body.formdata ?? []).some((r) => r.key && isFileRow(r))
}

/** A form-data body's fields as Form-data rows, in order. Only a file's name comes over, never its
 *  path or bytes; a field holding several files gives one File row each. */
function toMultipartRows(fields: PostmanBodyFormRow[]): MultipartRow[] {
  return fields.flatMap((field): MultipartRow[] => {
    const row = { key: field.key, value: '', enabled: !field.disabled }
    if (!isFileRow(field)) return [{ ...row, id: crypto.randomUUID(), value: field.value ?? '', kind: 'text' }]
    const sources = Array.isArray(field.src) && field.src.length > 0 ? field.src : [typeof field.src === 'string' ? field.src : '']
    return sources.map((src): MultipartRow => ({ ...row, id: crypto.randomUUID(), kind: 'file', fileName: fileBaseName(src) }))
  })
}

/** An enabled `Content-Type: multipart/form-data` header on a form-data request. It imports turned
 *  off: it has no boundary, and the sender sets its own. */
function isMultipartContentType(header: PostmanHeader, body: PostmanBody | null | undefined): boolean {
  return body?.mode === 'formdata' && !header.disabled && header.key?.trim().toLowerCase() === 'content-type'
    && /multipart\/form-data/i.test(header.value ?? '')
}

// Maps a Postman formdata/urlencoded body into the endpoint's own persisted `body`/
// `body_mode`, reusing the same row shape and serializer the in-app body editors
// use — previously nothing populated these at all (see `dtoFields`' doc comment
// above), so an imported form body always landed empty with zero values.
//
// A form-data body with a file field imports as Form-data, rows in order and disabled ones
// kept off; each file is chosen again before a Send. One with only text fields imports as
// urlencoded (as JSON it would reach the server as a different content type entirely).
//
// A urlencoded `endpoint.body` is a flattened *string* with no per-row `enabled` slot
// (unlike `headers`, which persists as a structured array) — a disabled row serialized
// as disabled would simply vanish from the string, not import as "disabled." Importing a
// disabled Postman row as enabled trades perfect fidelity for not silently losing the
// user's data; the report names those rows so they can be removed by hand.
function extractBody(body: PostmanBody | null | undefined): { body: string | null; bodyMode: EndpointBodyMode | null } {
  if (!body) return { body: null, bodyMode: null }

  if (isMultipartBody(body)) return { body: serializeMultipartRows(toMultipartRows(body.formdata ?? [])), bodyMode: 'multipart' }

  // A Postman `file` body imports as a Binary body naming the file (only its base name, never the
  // path or bytes); with no `src` it opens empty, asking for a file. Same text `serializeBinaryBody` writes.
  if (body.mode === 'file') {
    const name = fileBaseName(body.file?.src ?? '')
    return { body: name ? JSON.stringify({ file_name: name }) : null, bodyMode: 'binary' }
  }

  if (body.mode === 'formdata' || body.mode === 'urlencoded') {
    const source = body.mode === 'formdata' ? (body.formdata ?? []) : (body.urlencoded ?? [])
    const rows: FormBodyRow[] = source
      .filter((r) => r.key)
      .map((r) => ({ id: crypto.randomUUID(), key: r.key, value: r.value ?? '', enabled: true }))
    if (rows.length === 0) return { body: null, bodyMode: null }
    return { body: serializeUrlencodedRowsToBody(rows), bodyMode: 'urlencoded' }
  }

  if (body.mode === 'raw' && body.raw) {
    // A JSON object opens in Form so it's read as fields; text, a list or JSON holding a
    // `{{variable}}` outside a string stays Raw, the only mode that sends it unchanged.
    const formRows = defaultBodyMode(body.raw) === 'form' ? parseJsonBodyToFormRows(body.raw) : null
    // Stored the way Form writes it (two-space JSON), so a freshly imported endpoint isn't "unsaved".
    return formRows && formRows.length > 0 ? { body: serializeFormRowsToJson(formRows), bodyMode: 'form' } : { body: body.raw, bodyMode: 'raw' }
  }

  return { body: null, bodyMode: null }
}

function parseJsonBody(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // Non-JSON body — skip
  }
  return null
}

function extractHeaderMap(headers: PostmanHeader[] | undefined): Record<string, string> | null {
  const enabled = (headers ?? []).filter((h) => !h.disabled && h.key)
  if (enabled.length === 0) return null
  return Object.fromEntries(enabled.map((h) => [h.key, h.value ?? '']))
}

// Same source data as extractHeaderMap, shaped for the endpoint's own persisted
// `headers` field (EndpointHeaderRow[]) instead of the flat map examples use.
// Unlike the flat map, EndpointHeaderRow[] persists a real per-row `enabled` flag —
// so a header disabled in Postman is kept and imported as disabled, not dropped
// (previously it vanished entirely rather than importing toggled off).
// A form-data request's `Content-Type: multipart/form-data` header imports turned off (see
// `isMultipartContentType`). Postman doesn't save the multipart header it generates, so a
// text-only form-data request (urlencoded here) with no Content-Type of its own gets one,
// turned off: the mark the export reads to send the body as form-data again
// (`exportPostman.ts` `hasImportedMultipartHeader`).
function extractHeaderRows(headers: PostmanHeader[] | undefined, body?: PostmanBody | null): EndpointHeaderRow[] | null {
  const rows: EndpointHeaderRow[] = (headers ?? [])
    .filter((h) => h.key)
    .map((h) => ({ key: h.key, value: h.value ?? '', enabled: !h.disabled && !isMultipartContentType(h, body) }))
  const hasContentType = rows.some((h) => h.key.trim().toLowerCase() === 'content-type')
  if (isUrlencodedFormData(body) && !hasContentType) {
    rows.push({ key: 'Content-Type', value: 'multipart/form-data', enabled: false })
  }
  return rows.length > 0 ? rows : null
}

/** Whether a form-data body has only text fields, so it imports as a urlencoded body (`extractBody`). */
function isUrlencodedFormData(body: PostmanBody | null | undefined): boolean {
  return body?.mode === 'formdata' && !isMultipartBody(body) && (body.formdata ?? []).some((r) => r.key)
}

// Postman auth blocks carry their values as `[{ key, value }]` pairs (schema v2.1) or a
// plain `{ key: value }` object (older schema v2.0.0 exports) — flattened to one map here.
function authValues(block: PostmanAuthValue[] | Record<string, string | undefined> | undefined): Record<string, string> {
  if (!block) return {}
  if (Array.isArray(block)) {
    return Object.fromEntries(block.filter((v) => v.key).map((v) => [v.key, v.value ?? '']))
  }
  return Object.fromEntries(Object.entries(block).map(([k, v]) => [k, v ?? '']))
}

type MappedAuth = NonNullable<ImportPlan['collectionAuth']>

/** How a Postman auth block maps onto the app: a concrete auth type, `'none'` (an explicit
 *  `noauth`), `'empty'` (a mappable type with no value to preserve, e.g. a "Bearer Token"
 *  selection with nothing typed in — imports as 'inherit' silently), or `'unsupported'`
 *  (imports as 'inherit' with a `changes` entry). */
type AuthMapping = MappedAuth | 'none' | 'empty' | 'unsupported'

function postmanAuthQueryParams(auth: PostmanAuth | undefined): string[] {
  if (auth?.type !== 'apikey') return []
  const { key, in: location } = authValues(auth.apikey)
  return location === 'query' ? [key || 'api_key'] : []
}

function mapPostmanAuth(auth: PostmanAuth): AuthMapping {
  switch (auth.type) {
    case 'noauth':
      return 'none'
    case 'bearer': {
      const { token } = authValues(auth.bearer)
      return token ? { authType: 'bearer', authConfig: { type: 'bearer', token } } : 'empty'
    }
    case 'basic': {
      const { username, password } = authValues(auth.basic)
      return username
        ? { authType: 'basic', authConfig: { type: 'basic', username, password: password ?? '' } }
        : 'empty'
    }
    case 'apikey': {
      const { key, value, in: location } = authValues(auth.apikey)
      if (!value) return 'empty'
      // The app's API Key auth reads its value from a variable (a bare name or a `{{name}}`
      // template, see `authInjector.ts`) — a literal key has no place to live there.
      if (!value.includes('{{')) return 'unsupported'
      return location === 'query'
        ? { authType: 'api_key', authConfig: { type: 'api_key', keyVariable: value, keyLocation: 'query', keyParamName: key || 'api_key' } }
        : { authType: 'api_key', authConfig: { type: 'api_key', keyVariable: value, keyLocation: 'header', keyHeader: key || 'X-API-Key' } }
    }
    case 'oauth2':
      return mapPostmanOAuth2(authValues(auth.oauth2))
    default:
      return 'unsupported'
  }
}

/** A bare variable name the app can store a token under — Postman's `tokenName` is a free
 *  display label, so anything else keeps the default token variable. */
const TOKEN_VARIABLE_NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/

/** Postman grant → the app's grant. Authorization Code always uses PKCE here, so a non-PKCE
 *  Postman client gets PKCE too (providers accept the extra parameters). Postman defaults to
 *  Authorization Code when no grant is set. */
const POSTMAN_GRANTS: Record<string, 'client_credentials' | 'authorization_code'> = {
  client_credentials: 'client_credentials',
  authorization_code: 'authorization_code',
  authorization_code_with_pkce: 'authorization_code',
}

/** Postman OAuth 2.0 → the app's `oauth2` config (ADR 026 §9): Client Credentials and
 *  Authorization Code (with or without PKCE). Any other grant (password, implicit) imports
 *  as 'inherit' with a warning, and a block with no URL or client id at all as 'inherit'
 *  silently, like an empty Bearer Token — unless it holds a pasted token, which the app has
 *  nowhere to keep, so that one warns. The client secret is kept as written, a literal or a
 *  `{{var}}`, like a Basic password. */
function mapPostmanOAuth2(values: Record<string, string>): AuthMapping {
  const grantType = POSTMAN_GRANTS[values.grant_type || 'authorization_code']
  if (!grantType) return 'unsupported'
  // The app only sends the token as an Authorization header with a prefix.
  if ((values.addTokenTo && values.addTokenTo !== 'header') || values.headerPrefix === '') return 'unsupported'
  if (!values.accessTokenUrl && !values.authUrl && !values.clientId) return values.accessToken ? 'unsupported' : 'empty'
  const config: AuthConfig = {
    type: 'oauth2',
    grant_type: grantType,
    client_auth: values.client_authentication === 'body' ? 'body' : 'basic',
  }
  if (grantType === 'authorization_code' && values.authUrl) config.auth_url = values.authUrl
  if (values.accessTokenUrl) config.token_url = values.accessTokenUrl
  if (values.clientId) config.client_id = values.clientId
  if (values.clientSecret) config.client_secret = values.clientSecret
  if (values.scope) config.scope = values.scope
  if (values.headerPrefix && values.headerPrefix !== 'Bearer') config.scheme = values.headerPrefix
  if (values.tokenName && TOKEN_VARIABLE_NAME_RE.test(values.tokenName) && values.tokenName !== DEFAULT_OAUTH2_TOKEN_VARIABLE) {
    config.token_variable = values.tokenName
  }
  return { authType: 'oauth2', authConfig: config }
}

// An Example's `request_body` is a JSON object, so a formdata/urlencoded body maps to a
// `{ key: value }` object — the same shape the Form body editor serializes to. Before
// this, only raw JSON bodies were kept and every form-bodied example imported with no
// body at all. Disabled rows are left out, matching `extractHeaderMap`: an Example is a
// record of what that request actually sent, not the endpoint's full field list.
function extractExampleRequestBody(body: PostmanBody | null | undefined): Record<string, unknown> | null {
  if (!body) return null
  if (body.mode === 'raw') return parseJsonBody(body.raw)
  if (body.mode === 'formdata' || body.mode === 'urlencoded') {
    const rows = (body.mode === 'formdata' ? body.formdata : body.urlencoded) ?? []
    // A file field's value isn't the file, so it isn't what was sent either.
    const enabled = rows.filter((r) => r.key && !r.disabled && !isFileRow(r))
    if (enabled.length === 0) return null
    return Object.fromEntries(enabled.map((r) => [r.key, r.value ?? '']))
  }
  return null
}

// Like `extractHeaderMap`: an Example records what was sent, so disabled rows are left out.
function extractExampleQueryParams(url: PostmanUrlObj | string | undefined): Record<string, string> | null {
  const enabled = (extractQueryParams(url) ?? []).filter((q) => q.enabled)
  if (enabled.length === 0) return null
  return Object.fromEntries(enabled.map((q) => [q.key, q.value]))
}

// Each response's own `originalRequest` (the exact request that produced it) takes
// precedence; falls back to the item-level request when a response doesn't carry one.
function extractExamples(
  responses: PostmanResponse[] | undefined,
  fallbackRequest: PostmanRequest | undefined,
): ImportPlanExample[] {
  if (!responses) return []
  return responses.map((r) => {
    const req = r.originalRequest ?? fallbackRequest
    const responseBody = parseJsonBody(r.body)
    return {
      // A response saved without a name (`name: ""`) is still an example: the backend refuses a blank name.
      name: r.name?.trim() ? r.name : 'Example',
      statusCode: r.code ?? 200,
      responseBody,
      responseHeaders: extractHeaderMap(responseHeaders(r)),
      responseBodyText: responseBody === null && r.body?.trim() ? r.body : null,
      requestMethod: req?.method ? normalizeMethod(req.method) : null,
      requestUrl: req?.url ? extractPath(req.url) : null,
      requestHeaders: extractHeaderMap(req?.header),
      requestQueryParams: extractExampleQueryParams(req?.url),
      requestBody: extractExampleRequestBody(req?.body),
    }
  })
}

// ── "What changes" report (UX-import-silent-changes) ──────────────────────────

const AUTH_TYPE_LABELS: Record<string, string> = {
  basic: 'Basic',
  apikey: 'API-Key',
  oauth1: 'OAuth1',
  oauth2: 'OAuth2',
  digest: 'Digest',
  awsv4: 'AWS Signature',
  ntlm: 'NTLM',
  hawk: 'Hawk',
  edgegrid: 'Akamai EdgeGrid',
  jwt: 'JWT Bearer',
  asap: 'ASAP',
}

/** A Postman auth type as Postman's own auth menu names it, e.g. `apikey` → `API-Key`. */
export function formatPostmanAuthType(rawAuthType: string): string {
  return AUTH_TYPE_LABELS[rawAuthType] ?? rawAuthType
}

/** The report's wording, one entry per kind of change — the report groups requests under it. */
export const IMPORT_CHANGE_TEXT = {
  testScript: "Test scripts aren't imported — Postboy runs no scripts. To save a value from a response, use the request's Extractions tab.",
  testScriptRules: "Test scripts that save a response value into a variable import as Extractions rules — the value is saved after each Send, and no script runs.",
  testScriptRest: "The rest of the test script isn't imported — only lines that save a response value become Extractions rules, and Postboy runs no scripts.",
  preRequestScript: "Pre-request scripts aren't imported — Postboy runs no scripts.",
  graphqlBody: "GraphQL bodies aren't imported — Postboy has no GraphQL body.",
  descriptions: "Header, param and body field descriptions aren't imported.",
  folderDescription: "Folder descriptions aren't imported — Postboy folders have none.",
  collectionDescription: "The collection's description isn't imported into an existing project.",
  exampleRepeatedHeaders: 'An example response header that appears more than once keeps only its last value.',
  formDataBody: 'Form-data bodies without files import as x-www-form-urlencoded. A turned-off Content-Type: multipart/form-data header marks them, so an export sends them as form-data again.',
  multipartHeader: 'A Content-Type: multipart/form-data header imports turned off — the body is sent as x-www-form-urlencoded.',
  collectionAuth: "Collection auth is copied onto each request — the existing project keeps its own Default Auth.",
  disabledBodyFields: 'Disabled body fields import enabled — a body field has no on/off switch. Remove them if they shouldn\'t be sent.',
  maskedExamples: 'Example credentials masked as [redacted]',
  folderAuth: "Folder auth is copied onto each request — Postboy folders have no auth, so a later change means changing each request.",
  disabledVariables: 'Turned-off variables',
  generatedValues: 'Postman dynamic variables left empty',
} as const

/** `HEAD imports as GET — Postboy has no HEAD method.` */
export function methodChangeText(method: string): string {
  return `${method} imports as GET — Postboy has no ${method} method.`
}

/** `Digest auth imports as Inherit from Project — …` */
export function authChangeText(rawAuthType: string): string {
  return `${formatPostmanAuthType(rawAuthType)} auth imports as Inherit from Project — set a matching Project Default Auth, or set auth on each endpoint.`
}

/** `Leading {{base_url}}/api moves from the path into the Base URL, …` */
export function apiPrefixChangeText(token: string): string {
  return `The leading ${token ? `{{${token}}}` : ''}/api moves from the path into the Base URL, which must end in /api.`
}

function hasDescription(description: PostmanDescription | undefined): boolean {
  return extractDescription(description) !== null
}

function scriptCode(event: PostmanEvent): string {
  const exec = event.script?.exec
  return Array.isArray(exec) ? exec.join('\n') : (exec ?? '')
}

/** Which kinds of script (`prerequest`, `test`) the events hold, leaving out empty and disabled ones. */
function scriptKinds(events: PostmanEvent[] | undefined): Set<string> {
  const kinds = new Set<string>()
  for (const event of events ?? []) {
    if (!event.disabled && event.listen && scriptCode(event).trim()) kinds.add(event.listen)
  }
  return kinds
}

/** The Extractions rules a request's enabled test scripts stand for (UX-import-token-script). */
function requestScriptRules(events: PostmanEvent[] | undefined): ReturnType<typeof rulesFromPostmanScript> {
  const code = (events ?? []).filter((e) => !e.disabled && e.listen === 'test').map(scriptCode).join('\n')
  return rulesFromPostmanScript(code)
}

/** The report's entries for the scripts on a request, folder or the collection. */
function scriptChanges(events: PostmanEvent[] | undefined, subject: string, endpointId: string | null, folderId: string | null): ImportPlanChange[] {
  const kinds = scriptKinds(events)
  const changes: ImportPlanChange[] = []
  if (kinds.has('prerequest')) changes.push({ group: 'dropped', what: IMPORT_CHANGE_TEXT.preRequestScript, subject, endpointId, folderId })
  if (kinds.has('test')) changes.push({ group: 'dropped', what: IMPORT_CHANGE_TEXT.testScript, subject, endpointId, folderId })
  return changes
}

/** The report's entries for a folder's own scripts and description. */
function folderChanges(item: PostmanItem, name: string, folderId: string | null): ImportPlanChange[] {
  const changes = scriptChanges(item.event, name, null, folderId)
  if (hasDescription(item.description)) {
    changes.push({ group: 'dropped', what: IMPORT_CHANGE_TEXT.folderDescription, subject: name, endpointId: null, folderId })
  }
  return changes
}

/**
 * The caveat for an import into an existing project: collection-root auth is copied onto each request
 * that inherited it, since that project keeps its own Default Auth (see `executeImport`). A new
 * project takes the collection's auth as its Default Auth, so it has none.
 */
export function collectionAuthChanges(plan: ImportPlan, destinationMode: ImportDestination['mode']): ImportPlanChange[] {
  if (destinationMode !== 'existing' || plan.collectionAuth === null) return []
  return plan.endpoints
    .filter((ep) => ep.inheritsCollectionAuth)
    .map((ep): ImportPlanChange => ({ group: 'caveat', what: IMPORT_CHANGE_TEXT.collectionAuth, subject: ep.name, endpointId: ep._id, folderId: ep.folderId }))
}

/** A new project takes the collection's description as its own; an existing project keeps its own. */
export function collectionDescriptionChanges(plan: ImportPlan, destinationMode: ImportDestination['mode']): ImportPlanChange[] {
  if (destinationMode !== 'existing' || plan.collectionDescription === null || plan.collectionName === null) return []
  return [{ group: 'dropped', what: IMPORT_CHANGE_TEXT.collectionDescription, subject: plan.collectionName, endpointId: null, folderId: null }]
}

/** `Upload cover (cover, back)` — a request with the fields a change involves. */
function withFields(name: string, keys: string[]): string {
  const unique = [...new Set(keys)]
  return unique.length > 0 ? `${name} (${unique.join(', ')})` : name
}

/** The report's entry for a variable list's turned-off rows, named after the list. */
function disabledVariableChanges(owner: string, keys: (string | undefined)[]): ImportPlanChange[] {
  const named = keys.filter((key): key is string => !!key)
  if (named.length === 0) return []
  return [{ group: 'dropped', what: IMPORT_CHANGE_TEXT.disabledVariables, subject: withFields(owner, named), endpointId: null, folderId: null }]
}

/** The requests using Postman's generated values that nothing generates here (`{{$randomFirstName}}`): each
 *  imports as a variable with no value. The built-in four keep working, so they are not listed. */
function generatedValueChanges(endpoints: ImportPlanEndpoint[], collectionAuth: AuthConfig | undefined): ImportPlanChange[] {
  return endpoints.flatMap((ep): ImportPlanChange[] => {
    const texts = [...endpointTexts(ep), ...(ep.inheritsCollectionAuth ? authTexts(collectionAuth) : [])]
    const tokens = texts.flatMap((text) => parseVariableChips(text))
      .flatMap((part) => (part.type === 'var' && part.key.startsWith('$') && !isDynamicVariable(part.key) ? [`{{${part.key}}}`] : []))
    if (tokens.length === 0) return []
    return [{ group: 'changed', what: IMPORT_CHANGE_TEXT.generatedValues, subject: withFields(ep.name, tokens), endpointId: ep._id, folderId: ep.folderId }]
  })
}

/** Everything a request's import leaves out or changes, except its auth (see `traverseItems`). A test
 *  script that saves response values becomes `chainRules`; only the rest of it is dropped. */
function requestChanges(
  item: PostmanItem,
  req: PostmanRequest,
  name: string,
  endpointId: string,
  folderId: string | null,
  chainRules: EndpointChainRule[],
  scriptHasOtherCode: boolean,
): ImportPlanChange[] {
  const changes: ImportPlanChange[] = []
  const add = (group: ImportChangeGroup, what: string, subject = name) => changes.push({ group, what, subject, endpointId, folderId })
  const kinds = scriptKinds(item.event)
  if (kinds.has('prerequest')) add('dropped', IMPORT_CHANGE_TEXT.preRequestScript)
  if (chainRules.length > 0) {
    add('changed', IMPORT_CHANGE_TEXT.testScriptRules, withFields(name, chainRules.map((r) => r.variable_key)))
    if (scriptHasOtherCode) add('dropped', IMPORT_CHANGE_TEXT.testScriptRest)
  } else if (kinds.has('test')) {
    add('dropped', IMPORT_CHANGE_TEXT.testScript)
  }

  const method = (req.method ?? 'GET').toUpperCase()
  if (!HTTP_METHODS.includes(method as HttpMethod)) add('changed', methodChangeText(method))

  const body = req.body
  if (body?.mode === 'graphql') add('dropped', IMPORT_CHANGE_TEXT.graphqlBody)
  const formRows = body?.mode === 'formdata' ? (body.formdata ?? []) : body?.mode === 'urlencoded' ? (body.urlencoded ?? []) : []
  // A Form-data body keeps its rows as they were, files and turned-off ones included: nothing to report.
  const multipart = isMultipartBody(body)
  if (isUrlencodedFormData(body)) add('changed', IMPORT_CHANGE_TEXT.formDataBody)
  if (!multipart && (req.header ?? []).some((h) => isMultipartContentType(h, body))) add('changed', IMPORT_CHANGE_TEXT.multipartHeader)
  const disabledKeys = multipart ? [] : formRows.filter((r) => r.key && r.disabled).map((r) => r.key)
  if (disabledKeys.length > 0) add('changed', IMPORT_CHANGE_TEXT.disabledBodyFields, withFields(name, disabledKeys))

  const url = typeof req.url === 'object' ? req.url : undefined
  const describedRows = [...(req.header ?? []), ...(url?.query ?? []), ...(url?.variable ?? []), ...formRows]
  if (describedRows.some((row) => hasDescription(row.description))) add('dropped', IMPORT_CHANGE_TEXT.descriptions)

  const responses = item.response ?? []
  // `extractHeaderMap` keeps one value per name, so a repeated one (often `Set-Cookie`) loses the rest.
  const repeatedHeaders = responses.flatMap((r) => {
    const keys = responseHeaders(r).filter((h) => !h.disabled && h.key).map((h) => h.key)
    return keys.filter((key, i) => keys.indexOf(key) !== i)
  })
  if (repeatedHeaders.length > 0) add('changed', IMPORT_CHANGE_TEXT.exampleRepeatedHeaders, withFields(name, repeatedHeaders))
  return changes
}

// Mirrors ExtractResourceDialog.tsx's `defaultName` naming convention (human-readable
// Title Case, no "Resource" suffix) so Postman-imported Response Resources look like
// resources created any other way.
function defaultResourceName(endpointName: string): string {
  const cleaned = endpointName.replace(/[^a-zA-Z0-9\s]/g, ' ').trim()
  if (cleaned.length === 0) return 'Endpoint'
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
}

// Reuses `inferFieldType` (the same function `extractDTOFields` uses for request
// bodies) against the first example response with a parsed JSON object body.
function extractResourceFields(examples: ImportPlanExample[]): ImportPlanField[] {
  const withBody = examples.find((ex) => ex.responseBody !== null)
  if (!withBody?.responseBody) return []
  return Object.entries(withBody.responseBody).filter(([name]) => name.trim() !== '').map(([name, value]) => ({
    name,
    type: inferFieldType(value),
  }))
}

// Folders nest to their real Postman depth, capped at the same limit the backend enforces
// (`FolderService::MAX_DEPTH`) — a folder nested at or beyond that depth is flattened into
// its deepest allowed ancestor instead of being created as its own folder, since a plan that
// exceeded the cap would otherwise 422 partway through the sequential folder-creation loop in
// `executeImport`, aborting with folders/endpoints already half-created.
const MAX_FOLDER_DEPTH = 20

/** The nearest ancestor's auth block, and whether it is the collection's own root auth. */
interface InheritedAuth {
  auth: PostmanAuth
  fromCollection: boolean
}

// `inheritedAuth` carries the nearest ancestor's auth block (collection root, or the
// closest enclosing folder that set its own) down to requests that don't set their own
// — matching Postman's own inheritance model, where auth is very commonly configured
// once at the collection or folder root rather than repeated on every request (audit
// F-O3: previously every item lacking its *own* `request.auth` silently imported as
// 'none', with zero warning, even when the whole collection shared one auth scheme).
// The app has no folder-level auth, so a folder's auth is copied onto each descendant.
/** Descriptions on a request's query params, headers and form-body fields, as an endpoint's `field_notes`. */
function extractFieldNotes(req: PostmanRequest): Record<string, string> {
  const notes: Record<string, string> = {}
  const add = (prefix: string, key: string | null | undefined, description: PostmanDescription | undefined) => {
    const text = extractDescription(description)?.trim()
    if (key && text) notes[`${prefix}:${key}`] = text.slice(0, 2000)
  }
  if (typeof req.url === 'object') for (const q of req.url.query ?? []) add('query', q.key, q.description)
  for (const h of req.header ?? []) add('header', h.key, h.description)
  const rows = req.body?.mode === 'formdata' ? req.body.formdata : req.body?.mode === 'urlencoded' ? req.body.urlencoded : []
  for (const r of rows ?? []) if (!isFileRow(r)) add('body', r.key, r.description)
  return notes
}

/** The id the enrich import remembers a Postman request by: Postman's own item id when the export has
 *  one, else the request's folder path and name (stable across re-exports of the same collection). */
function postmanItemKey(item: PostmanItem, name: string, folders: ImportPlanFolder[], folderId: string | null): string {
  if (item.id?.trim()) return item.id.trim()
  const names: string[] = []
  for (let id = folderId; id !== null;) {
    const folder = folders.find((f) => f._id === id)
    if (!folder) break
    names.unshift(folder.name)
    id = folder.parentId
  }
  return `path:${[...names, name].join('/')}`.slice(0, 255)
}

function traverseItems(
  items: PostmanItem[],
  parentFolderId: string | null,
  depth: number,
  folders: ImportPlanFolder[],
  endpoints: ImportPlanEndpoint[],
  changes: ImportPlanChange[],
  nextId: () => string,
  nextEndpointId: () => string,
  inheritedAuth: InheritedAuth | null,
  flattenedFolderCounter: { count: number },
): void {
  for (const item of items) {
    if (Array.isArray(item.item)) {
      // Folder — skip if name missing or no child requests at any depth
      if (!item.name || item.item.length === 0) continue
      const folderAuth = item.auth ? { auth: item.auth, fromCollection: false } : inheritedAuth
      if (depth >= MAX_FOLDER_DEPTH) {
        // A flattened folder's own scripts and description go with the folder its requests land in.
        changes.push(...folderChanges(item, item.name, parentFolderId))
        flattenedFolderCounter.count++
        traverseItems(item.item, parentFolderId, depth, folders, endpoints, changes, nextId, nextEndpointId, folderAuth, flattenedFolderCounter)
        continue
      }
      const folderId = nextId()
      changes.push(...folderChanges(item, item.name, folderId))
      folders.push({ _id: folderId, name: item.name, parentId: parentFolderId, depth })
      traverseItems(item.item, folderId, depth + 1, folders, endpoints, changes, nextId, nextEndpointId, folderAuth, flattenedFolderCounter)
    } else if (item.request) {
      const req = item.request
      const name = item.name ?? 'Untitled'
      const examples = extractExamples(item.response, req)
      // Only an item lacking auth entirely inherits (Postman-level) — an explicit
      // `{"type":"noauth"}` is a deliberate per-request override and must not be
      // replaced by the ancestor's.
      const effective = req.auth ? { auth: req.auth, fromCollection: false } : inheritedAuth
      const mapping = effective ? mapPostmanAuth(effective.auth) : 'empty'
      const mapped = typeof mapping === 'object' ? mapping : null
      // App-level auth_type: default to 'inherit' (follow the Project's own default
      // auth) unless there's a genuinely distinct override worth preserving — a mapped
      // credential, or an explicit "no auth for this one request" choice.
      const authType: ImportPlanEndpoint['authType'] = mapped ? mapped.authType : mapping === 'none' ? 'none' : 'inherit'
      const { body: bodyValue, bodyMode } = extractBody(req.body)
      const endpointId = nextEndpointId()
      const authQueryParams = postmanAuthQueryParams(effective?.auth)
      const scriptRules = requestScriptRules(item.event)
      changes.push(...requestChanges(item, req, name, endpointId, parentFolderId, scriptRules.rules, scriptRules.hasOtherCode))
      endpoints.push({
        _id: endpointId,
        name,
        method: normalizeMethod(req.method),
        path: extractEndpointPath(req.url),
        authType,
        authConfig: mapped?.authConfig ?? null,
        inheritsCollectionAuth: effective?.fromCollection ?? false,
        authQueryParams,
        description: extractDescription(req.description),
        queryParams: extractQueryParams(req.url),
        folderId: parentFolderId,
        dtoFields: extractDTOFields(req.body),
        resourceFields: extractResourceFields(examples),
        examples,
        headers: extractHeaderRows(req.header, req.body),
        pathParams: extractPathParams(req.url),
        body: bodyValue,
        bodyMode,
        ...(scriptRules.rules.length > 0 && { chainRules: scriptRules.rules }),
        postmanItemId: postmanItemKey(item, name, folders, parentFolderId),
        matchPath: matchPathOf(req.url),
        fieldNotes: extractFieldNotes(req),
      })
      // Examples are readable by every project member, so a literal credential in one is masked on
      // the way in (`executeImport`); the report says which requests it happened to.
      if (examples.some((example) => maskImportedExample(example, authQueryParams).masked)) {
        changes.push({ group: 'changed', what: IMPORT_CHANGE_TEXT.maskedExamples, subject: name, endpointId, folderId: parentFolderId })
      }
      // An auth type the app can't represent falls back to 'inherit' above without
      // preserving its original config — surface it instead of dropping it with no
      // signal (P1-7).
      if (effective && mapping === 'unsupported') {
        changes.push({ group: 'changed', what: authChangeText(effective.auth.type), subject: name, endpointId, folderId: parentFolderId })
      } else if (effective && !req.auth && !effective.fromCollection && (mapped || mapping === 'none')) {
        changes.push({ group: 'caveat', what: IMPORT_CHANGE_TEXT.folderAuth, subject: name, endpointId, folderId: parentFolderId })
      }
    }
  }
}

/** A Postman variable row the import keeps: enabled, with a key. */
function enabledPostmanVariables(values: PostmanEnvValue[] | undefined): ImportPlanVariable[] {
  return (values ?? [])
    .filter((v) => v.enabled !== false && v.key)
    .map((v) => ({ key: v.key, value: v.value ?? null, ...(v.type === 'secret' && { secret: true }) }))
}

/**
 * Builds the plan from a Postman collection (or `null` when only variable files were chosen) and
 * any number of environment and globals files (`variableFiles`, sorted by `detectFileType`; any
 * other file is ignored). Environments keep the order they were chosen in.
 */
export function buildImportPlan(
  collectionJson: unknown | null,
  variableFiles: unknown[] | null = null,
): ImportPlan {
  const environments: ImportPlanEnvironment[] = []
  const globalVariables: ImportPlanVariable[] = []
  /** Whether an environment file sets a `baseUrl` of its own — before it is moved to `apiHost`. */
  let setsBaseUrl = false
  const variableChanges: ImportPlanChange[] = []
  for (const file of variableFiles ?? []) {
    const kind = detectFileType(file)
    const values = (file as PostmanEnvironment).values
    if (kind === 'globals' || kind === 'environment') {
      const owner = kind === 'globals' ? 'Globals' : (file as PostmanEnvironment).name?.trim() || 'Imported Environment'
      variableChanges.push(...disabledVariableChanges(owner, (values ?? []).filter((v) => v.enabled === false).map((v) => v.key)))
    }
    if (kind === 'globals') globalVariables.push(...enabledPostmanVariables(values))
    else if (kind === 'environment') {
      setsBaseUrl ||= enabledPostmanVariables(values).some((v) => isReservedBaseUrlKey(v.key) && !!v.value)
      environments.push({ name: (file as PostmanEnvironment).name?.trim() || 'Imported Environment', variables: environmentFileVariables(values) })
    }
  }

  if (collectionJson === null) {
    // Without a collection, only an environment's `baseUrl` (now `apiHost`) tells where its host is.
    const host = environmentHostBaseUrl('baseUrl', '', environments, setsBaseUrl)
    return {
      collectionName: null,
      collectionDescription: null,
      folders: [],
      endpoints: [],
      collectionVariables: [],
      environments,
      globalVariables,
      baseUrl: host?.baseUrl ?? null,
      baseUrlVariableKey: null,
      hostVariable: host?.variable ?? null,
      changes: variableChanges,
      collectionAuth: null,
      flattenedFolderCount: 0,
    }
  }

  const col = collectionJson as PostmanCollection
  const schema = col?.info?.schema ?? ''
  if (!schema.includes('v2.1') && !schema.includes('v2.0')) {
    throw new Error(
      schema
        ? `Unsupported collection schema: "${schema}". Export as Postman Collection v2.1 or v2.0.`
        : 'No schema field found in collection info. Export as Postman Collection v2.0 or v2.1.',
    )
  }

  let _counter = 0
  const nextId = () => `f${++_counter}`
  let _epCounter = 0
  const nextEndpointId = () => `e${++_epCounter}`
  const folders: ImportPlanFolder[] = []
  const endpoints: ImportPlanEndpoint[] = []
  const collectionName = col.info.name
  const changes: ImportPlanChange[] = [
    ...scriptChanges(col.event, collectionName, null, null),
    ...disabledVariableChanges(collectionName, (col.variable ?? []).filter((v) => v.disabled).map((v) => v.key)),
    ...variableChanges,
  ]
  const flattenedFolderCounter = { count: 0 }
  traverseItems(
    col.item ?? [], null, 0, folders, endpoints, changes, nextId, nextEndpointId,
    col.auth ? { auth: col.auth, fromCollection: true } : null, flattenedFolderCounter,
  )
  const rootAuthMapping = col.auth ? mapPostmanAuth(col.auth) : null
  const collectionAuth = typeof rootAuthMapping === 'object' ? rootAuthMapping : null

  // Detect base URL from collection variables (e.g., {{baseUrl}})
  let collectionVariables: ImportPlanVariable[] = (col.variable ?? [])
    .filter((v) => !v.disabled && v.key)
    .map((v) => ({ key: v.key, value: v.value ?? null }))

  const detectedBaseUrl = detectBaseUrlFromVariables(collectionVariables)
  let baseUrl = detectedBaseUrl?.value ?? null
  const baseUrlVariableKey = detectedBaseUrl?.key ?? null

  // `baseUrl` is reserved for the project's own Base URL (`isReservedBaseUrlKey`) — it
  // becomes `project.base_url` in `executeImport`, never a project variable, which the
  // app would store but never read back.
  if (baseUrlVariableKey !== null && isReservedBaseUrlKey(baseUrlVariableKey)) {
    collectionVariables = collectionVariables.filter((v) => !isReservedBaseUrlKey(v.key))
  }

  // `{{baseUrl}}/users` → `/users` when that variable is where the base URL came from.
  // These paths are already relative to the base, so the heuristics below skip them.
  const relativeEndpointIds = new Set<string>()
  if (baseUrlVariableKey !== null) {
    for (const ep of endpoints) {
      const relative = stripBaseUrlVariablePrefix(ep.path, baseUrlVariableKey)
      if (relative === null) continue
      ep.path = relative
      relativeEndpointIds.add(ep._id)
    }
  }

  // If no base URL from variables, try to extract from endpoint paths
  if (!baseUrl) {
    baseUrl = extractBaseUrlFromPaths(endpoints)
  }

  // If we found a base URL, strip it from all endpoint paths
  if (baseUrl) {
    for (const ep of endpoints) {
      if (relativeEndpointIds.has(ep._id)) continue
      ep.path = stripBaseUrlFromPath(ep.path, baseUrl)
    }
  }

  // With no base URL detected, the shared `{{host}}/api` prefix becomes the Base URL the user
  // sets — see `stripApiPrefixes`.
  const pathsBeforeApiStrip = new Map(endpoints.map((ep) => [ep, ep.path]))
  const apiPrefixToken = !baseUrl ? stripApiPrefixes(endpoints, relativeEndpointIds) : null
  if (apiPrefixToken !== null) {
    for (const ep of endpoints) {
      if (ep.path === pathsBeforeApiStrip.get(ep)) continue
      changes.push({ group: 'caveat', what: apiPrefixChangeText(apiPrefixToken), subject: ep.name, endpointId: ep._id, folderId: ep.folderId })
    }
  }

  // Each environment's host (UX-postman-env-base-url): when the environment files set the variable
  // the requests reach their host through, the Base URL becomes that variable, so Send goes to the
  // selected environment's host instead of the collection's.
  let host: ReturnType<typeof environmentHostBaseUrl> = null
  // A templated `baseUrl` (`https://{{host}}/api`) keeps the Base URL as it is: its `{{host}}` already
  // follows the environment, and as an `apiHost` value it would never resolve (one pass, `interpolate`).
  if (baseUrlVariableKey !== null && !(isReservedBaseUrlKey(baseUrlVariableKey) && baseUrl?.includes('{{'))) {
    host = environmentHostBaseUrl(baseUrlVariableKey, '', environments, setsBaseUrl)
    // The collection's own host stays the value for an environment that sets none, as in Postman.
    const hasApiHost = collectionVariables.some((v) => v.key.trim().toLowerCase() === API_HOST_VARIABLE.toLowerCase())
    if (host && isReservedBaseUrlKey(baseUrlVariableKey) && baseUrl && !hasApiHost) {
      collectionVariables.push({ key: API_HOST_VARIABLE, value: baseUrl })
    }
  } else if (apiPrefixToken) {
    host = environmentHostBaseUrl(apiPrefixToken, '/api', environments, setsBaseUrl)
  } else if (!baseUrl && endpoints.some((ep) => stripBaseUrlVariablePrefix(ep.path, 'baseUrl') !== null)) {
    // `{{baseUrl}}/users` with no usable collection value: the reserved variable can't resolve, so
    // the paths only work once they're relative to an `{{apiHost}}` Base URL.
    host = environmentHostBaseUrl('baseUrl', '', environments, setsBaseUrl)
    if (host) {
      for (const ep of endpoints) ep.path = stripBaseUrlVariablePrefix(ep.path, 'baseUrl') ?? ep.path
    }
  }
  if (host) baseUrl = host.baseUrl

  changes.push(...generatedValueChanges(endpoints, collectionAuth?.authConfig))

  return {
    collectionName,
    collectionDescription: extractDescription(col.info.description),
    folders,
    endpoints,
    collectionVariables,
    environments,
    globalVariables,
    baseUrl,
    baseUrlVariableKey,
    hostVariable: host?.variable ?? null,
    changes,
    collectionAuth,
    flattenedFolderCount: flattenedFolderCounter.count,
  }
}

export function allEndpointIds(plan: ImportPlan): Set<string> {
  return new Set(plan.endpoints.map((e) => e._id))
}

// Narrows a plan down to only the selected endpoints (and the folder chain each one
// needs), for the import preview's selection tree — a folder is kept only when at
// least one selected endpoint still lives somewhere under it, so excluding every
// endpoint in a folder makes that folder (and any now-empty ancestor) disappear from
// the plan entirely rather than importing as a dead, empty folder.
export function filterImportPlan(plan: ImportPlan, selectedEndpointIds: Set<string>): ImportPlan {
  const endpoints = plan.endpoints.filter((e) => selectedEndpointIds.has(e._id))

  const folderById = new Map(plan.folders.map((f) => [f._id, f]))
  const neededFolderIds = new Set<string>()
  for (const ep of endpoints) {
    let folderId = ep.folderId
    while (folderId !== null && !neededFolderIds.has(folderId)) {
      neededFolderIds.add(folderId)
      folderId = folderById.get(folderId)?.parentId ?? null
    }
  }
  const folders = plan.folders.filter((f) => neededFolderIds.has(f._id))
  // The report follows the selection: a request's changes go with it, a folder's with the folder.
  const changes = plan.changes.filter((c) =>
    c.endpointId !== null ? selectedEndpointIds.has(c.endpointId) : c.folderId === null || neededFolderIds.has(c.folderId))

  return { ...plan, folders, endpoints, changes }
}

export function planCounts(plan: ImportPlan) {
  return {
    folders: plan.folders.length,
    endpoints: plan.endpoints.length,
    examples: plan.endpoints.reduce((n, e) => n + e.examples.length, 0),
    variables:
      plan.collectionVariables.length +
      plan.environments.reduce((n, env) => n + env.variables.length, 0) +
      plan.globalVariables.length,
  }
}

// ── Placeholder variables ─────────────────────────────────────────────────────

/** The variable `key` column's length — a longer name can't be stored. */
const MAX_VARIABLE_KEY_LENGTH = 255

/** An urlencoded body is stored percent-encoded (`code=%7B%7Bcode%7D%7D`), but its rows open
 *  decoded, so its `{{name}}`s are read from the decoded text. */
function decodeUrlencodedBody(body: string): string {
  try {
    return decodeURIComponent(body)
  } catch {
    return body
  }
}

function authTexts(config: AuthConfig | null | undefined): string[] {
  return Object.values(config ?? {}).filter((value): value is string => typeof value === 'string')
}

/** The texts of a request whose `{{name}}`s are filled in when it's sent. */
function endpointTexts(ep: ImportPlanEndpoint): string[] {
  return [
    ep.path,
    ep.bodyMode === 'urlencoded' ? decodeUrlencodedBody(ep.body ?? '') : (ep.body ?? ''),
    ...(ep.queryParams ?? []).map((row) => row.value),
    ...(ep.headers ?? []).map((row) => row.value),
    ...Object.values(ep.pathParams ?? {}),
    ...authTexts(ep.authConfig),
  ]
}

/**
 * Every `{{name}}` the import writes into the project, in order of first appearance: each
 * endpoint's path, query-param, header and path-param values, body and auth fields, plus a
 * new project's Base URL and Default Auth. Parsed with the same `{{…}}` rule the request
 * editor highlights (`parseVariableChips`). Header and query-param *keys* are left out — they
 * are sent as written, never interpolated. Examples are left out too: they record what was
 * sent, they're never sent themselves. `baseUrl` is reserved for the Base URL, a blank name
 * isn't a variable, and a name past the key column's length can't be stored. Names differing
 * only in case count once (the first spelling wins), since variable keys are unique
 * case-insensitively on the server.
 */
export function planPlaceholderNames(plan: ImportPlan, newProject: boolean): string[] {
  const texts: string[] = []
  if (newProject) texts.push(plan.baseUrl ?? '', ...authTexts(plan.collectionAuth?.authConfig))
  texts.push(...plan.endpoints.flatMap(endpointTexts))

  const names = new Map<string, string>()
  for (const text of texts) {
    for (const part of parseVariableChips(text)) {
      if (part.type !== 'var') continue
      const name = part.key
      if (!name || isReservedBaseUrlKey(name) || isDynamicVariable(name) || name.length > MAX_VARIABLE_KEY_LENGTH) continue
      if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name)
    }
  }
  return [...names.values()]
}

interface VariableSeedTarget {
  /** Where a missing name is created: the first environment lacking it (the server copies a
   *  key added to one environment into every sibling that lacks it, values left empty), or
   *  `null` for a project with no environment, where it becomes a project variable instead. */
  environmentId: string | null
  /** The spelling to create it in — an existing environment's, when one has it in another
   *  casing, so the key set stays identical across environments. */
  key: string
}

/**
 * Where each name should be declared, following the Source Sync rule (ADR 032) so both
 * importers fill the Variables panel's Project tab the same way — every key there lives in
 * each environment. A name is skipped when every environment already has it, when the project
 * has it as a project variable (an empty environment value would shadow it — Environment
 * outranks Project in the resolver), or when it is one of the importing user's own Global
 * variables (an empty value in any shared scope would outrank and blank it out). Project and
 * environment keys compare case-insensitively, like the server's unique keys; a Global only
 * by its exact name, the way `{{…}}` resolves.
 */
async function placeholderSeedTargets(projectId: string, names: string[]): Promise<VariableSeedTarget[]> {
  const [projectVariables, environments, globalVariables] = await Promise.all([
    listProjectVariables(projectId),
    listEnvironments(projectId),
    listGlobalVariables(),
  ])
  const environmentVariables = await Promise.all(environments.map((env) => listEnvironmentVariables(env.id)))
  const projectKeys = new Set(projectVariables.map((v) => v.key.trim().toLowerCase()))
  const globalKeys = new Set(globalVariables.map((v) => v.key.trim()))
  /** lower-cased key → its spelling, per environment, in `environments` order. */
  const environmentKeys = environmentVariables.map((rows) => new Map(rows.map((v) => [v.key.trim().toLowerCase(), v.key.trim()])))

  const targets: VariableSeedTarget[] = []
  for (const name of names) {
    const lower = name.toLowerCase()
    if (projectKeys.has(lower) || globalKeys.has(name)) continue
    if (environments.length === 0) {
      targets.push({ environmentId: null, key: name })
      continue
    }
    // A shared environment first: the server mirrors a key added there into every environment,
    // while one added to the viewer's private `local` stays there (ADR 037 §3).
    const lackingAll = environments.flatMap((_, i) => (environmentKeys[i].has(lower) ? [] : [i]))
    if (lackingAll.length === 0) continue
    const lacking = lackingAll.find((i) => !environments[i].is_local) ?? lackingAll[0]
    const spelling = environmentKeys.find((keys) => keys.has(lower))?.get(lower) ?? name
    targets.push({ environmentId: environments[lacking].id, key: spelling })
  }
  return targets
}

/** The name an environment file's environment gets: `local` is reserved for each member's private
 *  local environment (ADR 037 §3; the server matches it exactly, after trimming), so a Postman
 *  environment called `local` becomes `local (imported)`. */
function environmentNameFor(fileName: string): string {
  return fileName === RESERVED_ENVIRONMENT_NAME ? `${RESERVED_ENVIRONMENT_NAME} (imported)` : fileName
}

interface GlobalVariableImport {
  created: number
  failedNames: string[]
}

/**
 * Writes a Postman globals file into the importing user's Global variables, filling only what has
 * no value: a Global that has one keeps it, one with no value takes the file's, and a missing one
 * is created. Keys compare case-insensitively, like the server's unique key. `baseUrl` is left out:
 * a Global `baseUrl` would replace every project's Base URL. Best effort: a refused name is
 * returned in `failedNames`.
 */
async function importGlobalVariables(variables: ImportPlanVariable[]): Promise<GlobalVariableImport> {
  const outcome: GlobalVariableImport = { created: 0, failedNames: [] }
  let rows: Map<string, Awaited<ReturnType<typeof listGlobalVariables>>[number]>
  try {
    rows = new Map((await listGlobalVariables()).map((row) => [row.key.trim().toLowerCase(), row]))
  } catch {
    outcome.failedNames = variables.map((v) => v.key.trim())
    return outcome
  }
  for (const v of variables) {
    const key = v.key.trim()
    const lower = key.toLowerCase()
    if (!key || isReservedBaseUrlKey(key)) continue
    const row = rows.get(lower)
    try {
      if (!row) {
        rows.set(lower, await createGlobalVariable({ key, value: v.value }))
        outcome.created++
      } else if (v.value && !row.value) {
        rows.set(lower, await updateGlobalVariable(row.id, { value: v.value }))
        outcome.created++
      }
    } catch {
      outcome.failedNames.push(key)
    }
  }
  return outcome
}

interface CollectionVariableImport {
  created: number
  target: 'environments' | 'project' | null
  failedNames: string[]
}

/**
 * Writes the collection's own variables where the Variables panel's Project tab lists them:
 * into every environment, each keeping its value (ADR 032, Postman amendment). A name is
 * skipped when every environment already has it (nothing is overwritten) or when the project
 * has it as a project variable (a project variable wins — an environment value would shadow
 * it); an environment that lacks a name another has gets it in that spelling. One with no
 * value is also skipped when it is one of the importing user's Global variables (exact name). The first
 * environment lacking a name gets it with its value, the server copies the key into every
 * other one that lacks it with no value, and those copies then get the value too. A project
 * with no environment gets project variables instead. Best effort, like the placeholder step:
 * a name the server refuses is skipped and returned in `failedNames`.
 */
export async function importCollectionVariables(projectId: string, variables: ImportPlanVariable[]): Promise<CollectionVariableImport> {
  const outcome: CollectionVariableImport = { created: 0, target: null, failedNames: [] }
  let projectKeys: Set<string>
  let globalKeys: Set<string>
  let environments: Awaited<ReturnType<typeof listEnvironments>>
  let environmentKeys: Map<string, string>[]
  try {
    const [projectVariables, listed, globalVariables] = await Promise.all([
      listProjectVariables(projectId),
      listEnvironments(projectId),
      // Only an empty variable needs them, so an unreadable list doesn't hold up the rest.
      listGlobalVariables().catch(() => []),
    ])
    const environmentVariables = await Promise.all(listed.map((env) => listEnvironmentVariables(env.id)))
    projectKeys = new Set(projectVariables.map((v) => v.key.trim().toLowerCase()))
    globalKeys = new Set(globalVariables.map((v) => v.key.trim()))
    environments = listed
    environmentKeys = environmentVariables.map((rows) => new Map(rows.map((v) => [v.key.trim().toLowerCase(), v.key.trim()])))
  } catch {
    outcome.failedNames = variables.map((v) => v.key.trim())
    return outcome
  }

  /** Per environment: lower-cased key → the key and value still to set on the row the server copied there. */
  const pendingValues = environments.map(() => new Map<string, { key: string; value: string }>())
  const seen = new Set<string>()
  for (const v of variables) {
    const key = v.key.trim()
    const lower = key.toLowerCase()
    if (!key || isReservedBaseUrlKey(key) || seen.has(lower) || projectKeys.has(lower)) continue
    seen.add(lower)
    // One with no value only declares the name, like a placeholder — skipped for the same
    // reason when it is one of the user's Global variables: an empty value would blank it out.
    if (!v.value && globalKeys.has(key)) continue
    try {
      if (environments.length === 0) {
        await createProjectVariable(projectId, { key, value: v.value })
        outcome.created++
        outcome.target = 'project'
        continue
      }
      // Shared environments first, so the key is mirrored to every environment; a key created in the
      // viewer's private `local` would stay there (ADR 037 §3).
      const lacking = environments
        .flatMap((_, i) => (environmentKeys[i].has(lower) ? [] : [i]))
        .sort((a, b) => Number(environments[a].is_local) - Number(environments[b].is_local))
      if (lacking.length === 0) continue
      const spelling = environmentKeys.find((keys) => keys.has(lower))?.get(lower) ?? key
      await createEnvironmentVariable(environments[lacking[0]].id, { key: spelling, value: v.value })
      outcome.created++
      outcome.target = 'environments'
      if (v.value) {
        for (const i of lacking.slice(1)) pendingValues[i].set(lower, { key: spelling, value: v.value })
      }
    } catch {
      outcome.failedNames.push(key)
    }
  }

  for (const [i, pending] of pendingValues.entries()) {
    if (pending.size === 0) continue
    let rows: Awaited<ReturnType<typeof listEnvironmentVariables>> = []
    try {
      rows = await listEnvironmentVariables(environments[i].id)
    } catch {
      // Every row below is then missing, so each name lands in failedNames.
    }
    for (const [lower, { key, value }] of pending) {
      const row = rows.find((r) => r.key.trim().toLowerCase() === lower)
      try {
        if (!row) throw new Error(`"${key}" was not copied into environment ${environments[i].id}`)
        await updateEnvironmentVariable(row.id, { value })
      } catch {
        if (!outcome.failedNames.includes(key)) outcome.failedNames.push(key)
      }
    }
  }
  return outcome
}

// ── Import orchestration ──────────────────────────────────────────────────────

export interface ImportOptions {
  /** When false, endpoints/examples still import in full — only the auto-created
   * Response Resource per endpoint (and its endpoint link) is skipped. */
  createResources: boolean
  /** Existing-project imports only: leave out every planned endpoint whose name and
   *  folder path (folder names from the root) match an endpoint already in the project,
   *  and import the rest into the project's matching folders instead of new copies.
   *  (Collection variables the project already has are left out with or without it — see
   *  `importCollectionVariables`.) */
  skipDuplicateEndpoints?: boolean
}

interface FolderNode {
  id: string
  parentId: string | null
  name: string
}

// Maps each folder id to a key for its full name path from the root (e.g. `["Users","Admin"]`),
// so a planned folder and an existing one compare by location rather than by id. Names are
// trimmed because the backend trims every string it stores.
function folderPathKeys(folders: FolderNode[]): Map<string, string> {
  const byId = new Map(folders.map((f) => [f.id, f]))
  const names = new Map<string, string[]>()
  function pathOf(id: string, seen: Set<string>): string[] {
    const cached = names.get(id)
    if (cached) return cached
    const folder = byId.get(id)
    if (!folder || seen.has(id)) return []
    seen.add(id)
    const parent = folder.parentId ? pathOf(folder.parentId, seen) : []
    const path = [...parent, folder.name.trim()]
    names.set(id, path)
    return path
  }
  return new Map(folders.map((f) => [f.id, JSON.stringify(pathOf(f.id, new Set()))]))
}

// An endpoint's location plus its name — root-level endpoints share the empty folder path.
function endpointKey(pathKeys: Map<string, string>, folderId: string | null, name: string): string {
  const folderPathKey = (folderId ? pathKeys.get(folderId) : undefined) ?? JSON.stringify([])
  return JSON.stringify([folderPathKey, name.trim()])
}

interface DuplicateScan {
  plan: ImportPlan
  skippedEndpointCount: number
  /** Planned folder `_id` → the existing folder at the same path, reused instead of created. */
  existingFolderIds: Map<string, string>
}

async function scanForDuplicates(plan: ImportPlan, projectId: string): Promise<DuplicateScan> {
  const [folders, endpoints] = await Promise.all([listFolders(projectId), listEndpoints(projectId)])

  const existingPathKeys = folderPathKeys(folders.map((f) => ({ id: f.id, parentId: f.parent_id, name: f.name })))
  const existingFolderByPath = new Map<string, string>()
  for (const folder of folders) {
    const key = existingPathKeys.get(folder.id)
    if (key && !existingFolderByPath.has(key)) existingFolderByPath.set(key, folder.id)
  }
  const existingEndpoints = new Set(
    endpoints.flatMap((e) => (e.name === null ? [] : [endpointKey(existingPathKeys, e.folder_id, e.name)])),
  )

  const plannedPathKeys = folderPathKeys(plan.folders.map((f) => ({ id: f._id, parentId: f.parentId, name: f.name })))
  const keptIds = new Set(
    plan.endpoints
      .filter((e) => !existingEndpoints.has(endpointKey(plannedPathKeys, e.folderId, e.name)))
      .map((e) => e._id),
  )
  const narrowed = filterImportPlan(plan, keptIds)

  const existingFolderIds = new Map<string, string>()
  for (const folder of narrowed.folders) {
    const existingId = existingFolderByPath.get(plannedPathKeys.get(folder._id)!)
    if (existingId) existingFolderIds.set(folder._id, existingId)
  }

  return {
    plan: narrowed,
    skippedEndpointCount: plan.endpoints.length - narrowed.endpoints.length,
    existingFolderIds,
  }
}

/** An environment file's environment in the destination project, matched or created by this import. */
interface ResolvedEnvironment {
  id: string
  name: string
  created: boolean
  /** Lower-cased keys that held a value before this import — the values it never overwrites. */
  valued: Set<string>
}

/** What the backend calls each field an import sends, in the words the Request tab uses. */
const IMPORT_FIELD_WORDS: Record<string, string> = {
  name: 'name',
  method: 'method',
  path: 'URL',
  request_url: 'URL',
  auth_type: 'auth type',
  auth_config: 'auth settings',
  headers: 'headers',
  query_params: 'query params',
  path_params: 'path variables',
  body: 'body',
  body_mode: 'body type',
  response_status_code: 'status code',
  request_method: 'method',
  parent_id: 'parent folder',
}

/**
 * Turns a failed save into a sentence that names the request and the field, for the import's error
 * screen: `Request "Create order" has no URL.` instead of the backend's `The path field is required.`
 * `subject` says what was being saved (`Request "Create order"`, `Folder "Auth"`). For a batch of fields,
 * `batchSubject` names the one field the backend refused (`fields.3.name`) from its position in the batch.
 */
export function describeImportFailure(subject: string, err: unknown, batchSubject?: (index: number) => string): Error {
  if (err instanceof ApiError && err.status === 422 && err.payload.errors) {
    const [field, messages] = Object.entries(err.payload.errors)[0] ?? []
    if (field !== undefined) {
      const [first, second, third] = field.split('.')
      const inBatch = batchSubject !== undefined && first === 'fields' && /^\d+$/.test(second ?? '')
      const key = inBatch ? (third ?? 'name') : first
      const who = inBatch ? batchSubject(Number(second)) : subject
      const word = IMPORT_FIELD_WORDS[key] ?? key.replace(/_/g, ' ')
      const raw = messages?.[0] ?? ''
      const message = inBatch ? raw.replace(field, word) : raw
      const text = /is required/i.test(message)
        ? `${who} has no ${word}.`
        : `${who} has a ${word} the app can't take: ${message.replace(/\.$/, '')}.`
      return new Error(text, { cause: err })
    }
  }
  if (err instanceof Error) return new Error(`${subject} couldn't be imported: ${err.message}`, { cause: err })
  return new Error(`${subject} couldn't be imported.`, { cause: err })
}

/** Runs one save of the import and, when it fails, says which request or folder it was (`describeImportFailure`). */
async function savingImport<T>(subject: string, save: () => Promise<T>, batchSubject?: (index: number) => string): Promise<T> {
  try {
    return await save()
  } catch (err) {
    throw describeImportFailure(subject, err, batchSubject)
  }
}

/** `destination` is `null` only for a plan with nothing but Global variables, which belong to no project. */
export async function executeImport(
  fullPlan: ImportPlan,
  destination: ImportDestination | null,
  onStep: ImportProgressCallback,
  options: ImportOptions = { createResources: false },
): Promise<ImportResult> {
  // A new project has nothing to duplicate, so the option only applies to an existing one.
  const duplicates =
    destination?.mode === 'existing' && options.skipDuplicateEndpoints
      ? await scanForDuplicates(fullPlan, destination.projectId)
      : null
  const plan = duplicates?.plan ?? fullPlan
  const existingFolderIds = duplicates?.existingFolderIds ?? new Map<string, string>()

  // For existing projects, always load existing folders to compute the correct base order
  // for new folders (highest existing order per parent + 1), regardless of whether
  // the duplicate scan runs (which only happens when skipDuplicateEndpoints is on).
  let existingFolderOrdersByParent = new Map<string | null, number>()
  if (destination?.mode === 'existing') {
    const existingFolders = await listFolders(destination.projectId)
    existingFolderOrdersByParent = new Map<string | null, number>()
    for (const folder of existingFolders) {
      const parentKey = folder.parent_id
      const currentMax = existingFolderOrdersByParent.get(parentKey) ?? -1
      existingFolderOrdersByParent.set(parentKey, Math.max(currentMax, folder.order))
    }
  }

  const result: ImportResult = {
    projectId: null,
    folderCount: 0,
    endpointCount: 0,
    dtoCount: 0,
    resourceCount: 0,
    exampleCount: 0,
    variableCount: 0,
    collectionVariableTarget: null,
    collectionVariableFailedNames: [],
    firstEndpointId: null,
    skippedEndpointCount: duplicates?.skippedEndpointCount ?? 0,
    placeholderVariableCount: 0,
    placeholderVariableTarget: null,
    placeholderFailedNames: [],
    placeholderUncheckedNames: [],
    environments: [],
    selectedEnvironmentId: null,
    baseUrlFollows: null,
    baseUrlKept: null,
    secretOverrideCount: 0,
    secretOverrideFailedNames: [],
    globalVariableCount: 0,
    globalVariableFailedNames: [],
    changes: destination
      ? [...plan.changes, ...collectionAuthChanges(plan, destination.mode), ...collectionDescriptionChanges(plan, destination.mode)]
      : plan.changes,
  }

  const endpointsWithDTO = plan.endpoints.filter((e) => e.dtoFields.length > 0)
  const endpointsWithResource = options.createResources
    ? plan.endpoints.filter((e) => e.resourceFields.length > 0)
    : []
  const totalExamples = plan.endpoints.reduce((n, e) => n + e.examples.length, 0)
  const hasCollVars = plan.collectionVariables.length > 0
  const placeholderNames = planPlaceholderNames(plan, destination?.mode === 'new')

  let done = 0
  const total =
    (plan.globalVariables.length > 0 ? 1 : 0) +
    (destination?.mode === 'new' ? 1 : 0) +
    (result.skippedEndpointCount > 0 ? 1 : 0) +
    (plan.folders.length - existingFolderIds.size) +
    plan.endpoints.length +
    endpointsWithDTO.length +
    endpointsWithResource.length +
    plan.endpoints.filter((e) => (e.chainRules?.length ?? 0) > 0).length +
    totalExamples +
    (hasCollVars ? 1 : 0) +
    plan.environments.length +
    (destination?.mode === 'existing' && plan.hostVariable !== null ? 1 : 0) +
    (placeholderNames.length > 0 ? 1 : 0)

  function step(label: string) {
    done++
    onStep(label, done, total)
  }

  // ── Step 0: Globals file → the user's Global variables ─────────────────
  // First, so the variable steps below see them: a collection variable with no value, or a
  // placeholder, that is one of the user's Globals is left out (an empty value would blank it out).
  async function importGlobalVariablesStep() {
    const imported = await importGlobalVariables(plan.globalVariables)
    result.globalVariableCount = imported.created
    result.globalVariableFailedNames = imported.failedNames
    const failedNote = imported.failedNames.length > 0 ? ` — ${imported.failedNames.length} couldn't be saved` : ''
    step(
      imported.created > 0
        ? `Added ${imported.created} Global variable${imported.created === 1 ? '' : 's'}${failedNote}`
        : imported.failedNames.length > 0
          ? `${imported.failedNames.length} Global variable${imported.failedNames.length === 1 ? '' : 's'} couldn't be saved`
          : 'Your Global variables already had every value',
    )
  }
  if (plan.globalVariables.length > 0) await importGlobalVariablesStep()

  if (destination === null) return result

  // ── Step 1: Project ──────────────────────────────────────────────────────
  let projectId: string
  // The collection's root auth becomes a new project's Default Auth, so the endpoints that
  // inherited it import as 'inherit' instead of each carrying a copy. An existing project
  // keeps its own Default Auth, so there they keep the copy.
  const usesCollectionAuth = destination.mode === 'new' && plan.collectionAuth !== null
  if (destination.mode === 'new') {
    const project = await createProject({
      name: destination.name,
      ...(plan.collectionDescription && { description: plan.collectionDescription }),
      base_url: plan.baseUrl,
      ...(plan.collectionAuth && {
        default_auth_type: plan.collectionAuth.authType,
        default_auth_config: plan.collectionAuth.authConfig as unknown as Record<string, string>,
      }),
    })
    projectId = project.id
    step('Created project')
  } else {
    projectId = destination.projectId
  }
  result.projectId = projectId

  if (result.skippedEndpointCount > 0) {
    step(`Skipped ${result.skippedEndpointCount} duplicate endpoint${result.skippedEndpointCount === 1 ? '' : 's'}`)
  }

  // ── Step 2: Folders (grouped by depth — every depth-N folder's parent is a
  // depth-(N-1) folder, so a depth level's siblings have no create-order dependency
  // on each other and can be created concurrently; depth levels themselves stay
  // sequential to preserve the parent-before-child ordering guarantee) ────────
  // existingFolderOrdersByParent was computed earlier (for all existing projects)
  // For existing projects, compute starting order per parent after the highest existing sibling
  const baseOrders = new Map<string | null, number>()
  for (const [parentId, maxOrder] of existingFolderOrdersByParent) {
    baseOrders.set(parentId, maxOrder + 1)
  }
  // Compute plan sibling orders, then add the base order for the parent.
  // The base order is keyed by existing folder API ID (or null for root),
  // so we need to map the plan's parentId through existingFolderIds.
  const planOrders = folderSiblingOrders(plan.folders)
  const orders = new Map<string, number>()
  for (const folder of plan.folders) {
    const planParentId = folder.parentId
    // If the parent is an existing folder, use its API ID to look up the base order
    const existingParentId = planParentId ? existingFolderIds.get(planParentId) : null
    const baseOrderKey = existingParentId ?? planParentId
    const planOrder = planOrders.get(folder._id) ?? 0
    const baseOrder = baseOrders.get(baseOrderKey) ?? 0
    orders.set(folder._id, planOrder + baseOrder)
  }
  const folderIdMap = new Map<string, string>()
  const foldersByDepth = new Map<number, ImportPlanFolder[]>()
  for (const folder of plan.folders) {
    const group = foldersByDepth.get(folder.depth)
    if (group) group.push(folder)
    else foldersByDepth.set(folder.depth, [folder])
  }
  const depths = [...foldersByDepth.keys()].sort((a, b) => a - b)

  for (const depth of depths) {
    await Promise.all(
      foldersByDepth.get(depth)!.map(async (folder) => {
        const existingId = existingFolderIds.get(folder._id)
        if (existingId) {
          folderIdMap.set(folder._id, existingId)
          return
        }
        const parentApiId = folder.parentId ? (folderIdMap.get(folder.parentId) ?? null) : null
        const created = await savingImport(`Folder "${folder.name}"`, () => createFolder(projectId, {
          name: folder.name,
          parent_id: parentApiId,
          order: orders.get(folder._id),
        }))
        folderIdMap.set(folder._id, created.id)
        result.folderCount++
        step(`Created folder "${folder.name}"`)
      }),
    )
  }

  // ── Step 3: Endpoints, DTOs, Examples ───────────────────────────────────
  for (const ep of plan.endpoints) {
    const folderApiId = ep.folderId ? (folderIdMap.get(ep.folderId) ?? null) : null
    // Re-import overlap guard: ensure path doesn't start with the base URL's path segment
    const safePath = guardAgainstOverlap(ep.path, plan.baseUrl)
    const inheritsProjectAuth = usesCollectionAuth && ep.inheritsCollectionAuth
    const created = await savingImport(`Request "${ep.name}"`, () => createEndpoint(projectId, {
      method: ep.method,
      // The backend refuses an empty path; a request whose URL is the base URL itself is the root.
      path: safePath.trim() === '' ? '/' : safePath,
      name: ep.name,
      description: ep.description,
      auth_type: inheritsProjectAuth ? 'inherit' : ep.authType,
      auth_config: inheritsProjectAuth ? null : ep.authConfig,
      folder_id: folderApiId,
      query_params: ep.queryParams,
      headers: ep.headers,
      path_params: ep.pathParams,
      body: ep.body,
      body_mode: ep.bodyMode,
    }))
    result.endpointCount++
    if (result.firstEndpointId === null) result.firstEndpointId = created.id
    step(`Created endpoint "${ep.name}"`)

    // Creation takes no rules (ADR 034 §3), so a test script's Extractions rules follow in a save.
    if (ep.chainRules && ep.chainRules.length > 0) {
      await updateEndpoint(created.id, { chain_rules: ep.chainRules })
      step(`Saved Extractions for "${ep.name}"`)
    }

    if (ep.dtoFields.length > 0) {
      const dto = await createDTO(created.id, {})
      const fields = ep.dtoFields.map((field) => ({
        name: field.name,
        type: field.type,
        required: false,
      }))
      // The batch route rejects more than 100 fields per request; send them in chunks
      // so an endpoint whose body has 101+ top-level keys still imports.
      for (let i = 0; i < fields.length; i += 100) {
        await savingImport(
          `The body fields of request "${ep.name}"`,
          () => createBatchFieldsForDTO(dto.id, fields.slice(i, i + 100)),
          (n) => `Body field "${fields[i + n]?.name ?? ''}" of request "${ep.name}"`,
        )
      }
      result.dtoCount++
      step(`Created DTO for "${ep.name}"`)
    }

    if (options.createResources && ep.resourceFields.length > 0) {
      const resource = await createResource(projectId, { name: defaultResourceName(ep.name) })
      const resourceFields = ep.resourceFields.map((field) => ({
        name: field.name,
        type: field.type,
        required: false,
      }))
      // The batch route rejects more than 100 fields per request; send them in chunks
      // so a response whose body has 101+ top-level keys still imports.
      for (let i = 0; i < resourceFields.length; i += 100) {
        await savingImport(
          `The response fields of request "${ep.name}"`,
          () => createBatchFieldsForResource(resource.id, resourceFields.slice(i, i + 100)),
          (n) => `Response field "${resourceFields[i + n]?.name ?? ''}" of request "${ep.name}"`,
        )
      }
      // Inferred from an example response body, so it describes the whole body (ADR 030).
      await updateEndpoint(created.id, { resource_id: resource.id, response_wrapped: false })
      result.resourceCount++
      step(`Created resource for "${ep.name}"`)
    }

    for (const [order, ex] of ep.examples.entries()) {
      // Masked like Save as Example and the Enrich import do: every project member can read examples.
      await savingImport(`Example "${ex.name}" of request "${ep.name}"`, () => createExample(created.id, {
        ...maskedExamplePayload(ex, ep.authQueryParams),
        // The collection's order, so the Examples list and a later export keep it.
        order,
      }))
      result.exampleCount++
      step(`Created example "${ex.name}"`)
    }
  }

  // ── Step 4: Environment files → matched or created environments ─────────
  // Resolved before the collection variables, so those land in them too (also in a project that
  // had no environment). Each file is matched by its exact name among the shared environments, the
  // way a push names its environment (ADR 031 §1), else created; files sharing a name share one.
  const resolvedEnvironments = new Map<string, ResolvedEnvironment>()
  if (plan.environments.length > 0) {
    const existing = (await listEnvironments(projectId)).filter((env) => !env.is_local)
    const names = [...new Set(plan.environments.map((file) => environmentNameFor(file.name)))]
    for (const name of names) {
      const match = existing.find((env) => env.name.trim() === name)
      if (!match) continue
      const rows = await listEnvironmentVariables(match.id)
      resolvedEnvironments.set(name, {
        id: match.id,
        name,
        // A default this import's own project started with counts as created by it.
        created: destination.mode === 'new',
        valued: new Set(rows.filter((row) => row.value).map((row) => row.key.trim().toLowerCase())),
      })
    }
    // A project this import created starts with empty `development` and `production`
    // (`EnvironmentService::createDefaults`); with environment files, it keeps only theirs.
    if (destination.mode === 'new') {
      const matchedIds = new Set([...resolvedEnvironments.values()].map((env) => env.id))
      for (const env of existing) if (!matchedIds.has(env.id)) await deleteEnvironment(env.id)
    }
    for (const name of names) {
      if (resolvedEnvironments.has(name)) continue
      const env = await createEnvironment(projectId, { name })
      resolvedEnvironments.set(name, { id: env.id, name, created: true, valued: new Set() })
    }
    result.environments = names.map((name) => {
      const { id, created } = resolvedEnvironments.get(name)!
      return { id, name, created }
    })
  }

  // ── Step 4b: an existing project's Base URL follows the environment ─────
  // A new project is created with the template. An existing one gets it only while its Base URL is
  // empty — one already set is the team's and stays, and the done screen says how to follow the
  // environment instead (the same rule a push follows, UX-sync-no-base-url).
  if (plan.hostVariable !== null) {
    const template = plan.baseUrl ?? ''
    if (destination.mode === 'new') {
      result.baseUrlFollows = template
    } else {
      // Unread (or not found), the Base URL is left alone rather than taken for empty and overwritten.
      const projects = await listProjects().catch(() => null)
      const project = projects?.find((p) => p.id === projectId)
      const current = project === undefined ? undefined : (project.base_url?.trim() ?? '')
      if (current === undefined) {
        result.baseUrlKept = ''
      } else if (current === '') {
        const saved = await updateProject(projectId, { base_url: template }).then(() => true, () => false)
        if (saved) result.baseUrlFollows = template
        else result.baseUrlKept = ''
      } else if (current.includes(`{{${plan.hostVariable}}}`)) {
        result.baseUrlFollows = current
      } else {
        result.baseUrlKept = current
      }
      step(
        result.baseUrlFollows !== null
          ? `The Base URL follows each environment's {{${plan.hostVariable}}}`
          : result.baseUrlKept
            ? `Kept the project's Base URL ${result.baseUrlKept}`
            : "Couldn't set the project's Base URL",
      )
    }
  }

  // ── Step 5: Collection variables → every environment ─────────────────────
  if (hasCollVars) {
    const imported = await importCollectionVariables(projectId, plan.collectionVariables)
    result.variableCount += imported.created
    result.collectionVariableTarget = imported.target
    result.collectionVariableFailedNames = imported.failedNames
    const added = imported.created
    const where = imported.target === 'project' ? 'as project variables' : 'to every environment'
    const failedNote = imported.failedNames.length > 0 ? ` — ${imported.failedNames.length} couldn't be saved everywhere` : ''
    step(
      added > 0
        ? `Added ${added} collection variable${added === 1 ? '' : 's'} ${where}${failedNote}`
        : imported.failedNames.length > 0
          ? `${imported.failedNames.length} collection variable${imported.failedNames.length === 1 ? '' : 's'} couldn't be added`
          : 'The project already has every collection variable',
    )
  }

  // ── Step 6: Each environment file's values ───────────────────────────────
  // Fills only what had no value before this import: a value the environment already had is
  // never overwritten, while one this import just wrote (a collection value) gives way to the
  // file's, as an environment value beats a collection value in Postman. A key the environment
  // lacks is created, and the server copies it with no value into every sibling lacking it (ADR 032).
  /** lower-cased key → the collection's value, for a created environment's keys the file doesn't set. */
  const collectionValues = new Map(
    plan.collectionVariables.flatMap((v) => (v.value ? [[v.key.trim().toLowerCase(), v.value] as const] : [])),
  )
  // A Postman `secret` value becomes the importer's own override for that environment (ADR 036):
  // the shared environment only declares the key, with no value, for teammates to fill in with
  // theirs. Read once, only when a file has one; unreadable, every secret is named as not saved.
  const hasSecrets = plan.environments.some((file) => file.variables.some((v) => v.secret))
  const overrides = hasSecrets ? await listVariableOverrides(projectId).catch(() => null) : []
  for (const file of plan.environments) {
    const env = resolvedEnvironments.get(environmentNameFor(file.name))!
    const rows = new Map((await listEnvironmentVariables(env.id)).map((row) => [row.key.trim().toLowerCase(), row]))
    const fileKeys = new Set(file.variables.map((v) => v.key.trim().toLowerCase()))
    let written = 0
    let created = 0
    let savedSecrets = 0
    for (const v of file.variables) {
      const key = v.key.trim()
      const lower = key.toLowerCase()
      // `baseUrl` is reserved for the project's Base URL, which no environment variable can hold.
      if (!key || isReservedBaseUrlKey(key)) continue
      const row = rows.get(lower)
      if (v.secret) {
        // A Postman `secret` stays a secret here (VAR-SECRET-FLAG): the key is switched to Secret, never off.
        if (!row) rows.set(lower, await createEnvironmentVariable(env.id, { key, value: null, is_secret: true }))
        else if (row.is_secret !== true) rows.set(lower, await updateEnvironmentVariable(row.id, { is_secret: true }))
        // Fill only: not when the environment already had a shared value, or this user an override
        // with a value — this environment's own, or an all-environments one it would shadow (ADR 036 §3).
        if (!v.value || env.valued.has(lower)) continue
        const sameKey = (o: { key: string }) => o.key.trim().toLowerCase() === lower
        const existing = overrides?.find((o) => o.environment_id === env.id && sameKey(o))
        if (existing?.value || overrides?.some((o) => o.environment_id === null && sameKey(o) && o.value)) continue
        try {
          if (overrides === null) throw new Error('Your overrides could not be read')
          if (existing) await updateVariableOverride(existing.id, { value: v.value })
          else overrides.push(await createVariableOverride(projectId, { key: row?.key.trim() ?? key, value: v.value, environment_id: env.id }))
          result.secretOverrideCount++
          savedSecrets++
        } catch {
          result.secretOverrideFailedNames.push(key)
        }
        continue
      }
      if (!row) {
        rows.set(lower, await createEnvironmentVariable(env.id, { key, value: v.value }))
        written++
        created++
      } else if (v.value && row.value !== v.value && !env.valued.has(lower)) {
        rows.set(lower, await updateEnvironmentVariable(row.id, { value: v.value }))
        written++
      }
    }
    // A created environment starts with its siblings' keys and no values; a collection variable
    // the file doesn't set takes the collection's value, as it would in Postman.
    if (env.created) {
      for (const [lower, row] of rows) {
        const value = collectionValues.get(lower)
        if (value && !row.value && !fileKeys.has(lower)) await updateEnvironmentVariable(row.id, { value })
      }
    }
    result.variableCount += created
    const renamedNote = file.name === RESERVED_ENVIRONMENT_NAME
      ? ` ("${RESERVED_ENVIRONMENT_NAME}" is reserved for your private local environment)`
      : ''
    const secretsNote = savedSecrets > 0
      ? ` · ${savedSecrets} secret value${savedSecrets === 1 ? '' : 's'} saved as your override${savedSecrets === 1 ? '' : 's'}`
      : ''
    step(
      (env.created
        ? `Created environment "${env.name}"${renamedNote}`
        : written > 0
          ? `Filled ${written} variable${written === 1 ? '' : 's'} in environment "${env.name}"${renamedNote}`
          : savedSecrets > 0
            ? `Environment "${env.name}"${renamedNote}`
            : `Environment "${env.name}" already had every value${renamedNote}`) + secretsNote,
    )
  }

  // ── Step 7: Undeclared {{placeholders}} → empty variables in every environment ──
  // Runs last, so the collection and environment variables just created count as declared.
  // Best effort: everything above is already written, so a failure here (the read-back, or a
  // key the server refuses) skips the names it affects instead of failing the whole import —
  // a retry into a new project would duplicate everything.
  if (placeholderNames.length > 0) {
    let targets: VariableSeedTarget[] | null = null
    try {
      targets = await placeholderSeedTargets(projectId, placeholderNames)
    } catch {
      result.placeholderUncheckedNames = placeholderNames
    }
    for (const target of targets ?? []) {
      try {
        if (target.environmentId === null) {
          await createProjectVariable(projectId, { key: target.key, value: null })
        } else {
          await createEnvironmentVariable(target.environmentId, { key: target.key, value: null })
        }
        result.placeholderVariableCount++
        result.placeholderVariableTarget = target.environmentId === null ? 'project' : 'environments'
      } catch {
        result.placeholderFailedNames.push(target.key)
      }
    }
    const added = result.placeholderVariableCount
    const failed = result.placeholderFailedNames.length
    const failedNote = failed > 0 ? ` — ${failed} couldn't be added` : ''
    step(
      result.placeholderUncheckedNames.length > 0
        ? "Couldn't check which {{placeholder}} variables already exist — none were added"
        : added > 0
          ? `Added ${added} empty variable${added === 1 ? '' : 's'} for the requests' {{placeholders}}${failedNote}`
          : failed > 0
            ? `${failed} {{placeholder}} variable${failed === 1 ? '' : 's'} couldn't be added`
            : 'Every {{placeholder}} the requests use already has a variable',
    )
  }

  // ── Step 8: Select the first environment file's environment for the importer ──
  // The selection is per account (ADR 037 §1); the caller also selects it in this browser. Saving
  // it is best effort — everything is imported by now.
  if (plan.environments.length > 0) {
    const first = resolvedEnvironments.get(environmentNameFor(plan.environments[0].name))!
    result.selectedEnvironmentId = first.id
    await activateEnvironment(first.id).catch(() => undefined)
  }

  return result
}
