import { listFolders } from '@/features/folders/api'
import { listEndpoints } from '@/features/endpoints/api'
import { listExamples } from '@/features/examples/api'
import { listEnvironmentVariables, listEnvironments, listProjectVariables } from '@/features/variables/api'
import { migrateAuthConfig, type AuthConfig } from '@/lib/authInjector'
import { oauth2TokenVariable } from '@/lib/oauth2'
import { BODY_METHODS } from '@/lib/constants'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import { extractPathParamKeys } from '@/lib/urlTokens'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'
import type { EndpointExample } from '@/types/example'
import type { Folder } from '@/types/folder'
import type { Project } from '@/types/project'
import type { ProjectVariable } from '@/types/variable'

// Builds a Postman Collection v2.1 file from a project, entirely client-side — the
// counterpart to `importPostman.ts`, which reads this output back into the same tree.

export const POSTMAN_V21_SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'

// ── Postman v2.1 output shapes ────────────────────────────────────────────────

interface PostmanKeyValue {
  key: string
  value: string
  disabled?: boolean
}

interface PostmanAuthEntry {
  key: string
  value: string
  type: 'string'
}

export interface PostmanAuth {
  type: 'noauth' | 'bearer' | 'basic' | 'apikey' | 'oauth2'
  bearer?: PostmanAuthEntry[]
  basic?: PostmanAuthEntry[]
  apikey?: PostmanAuthEntry[]
  oauth2?: PostmanAuthEntry[]
}

interface PostmanUrl {
  raw: string
  host?: string[]
  path?: string[]
  query?: PostmanKeyValue[]
  variable?: Array<{ key: string; value: string }>
}

type PostmanBody =
  | { mode: 'raw'; raw: string; options: { raw: { language: 'json' } } }
  | { mode: 'urlencoded'; urlencoded: PostmanKeyValue[] }

interface PostmanRequest {
  method: string
  header: PostmanKeyValue[]
  url: PostmanUrl
  description?: string
  body?: PostmanBody
  auth?: PostmanAuth
}

interface PostmanResponse {
  name: string
  originalRequest: Omit<PostmanRequest, 'auth' | 'description'>
  code: number
  _postman_previewlanguage?: 'json'
  header: PostmanKeyValue[]
  body: string
}

export interface PostmanRequestItem {
  name: string
  request: PostmanRequest
  response: PostmanResponse[]
}

export interface PostmanFolderItem {
  name: string
  item: PostmanItem[]
}

export type PostmanItem = PostmanRequestItem | PostmanFolderItem

export interface PostmanCollection {
  info: { name: string; description?: string; schema: string }
  item: PostmanItem[]
  auth?: PostmanAuth
  variable: Array<{ key: string; value: string }>
}

// ── Input ─────────────────────────────────────────────────────────────────────

export interface PostmanExportSource {
  project: Project
  folders: Folder[]
  endpoints: Endpoint[]
  /** Keyed by endpoint id; an endpoint with no entry has no examples. */
  examplesByEndpoint: Record<string, EndpointExample[]>
  variables: ProjectVariable[]
  /** Every environment variable key in the project, each once — exported by name only. */
  environmentVariableKeys: string[]
}

export interface PostmanExportOptions {
  /** Off by default: variables carry no secret flag, so their values stay out of the file
   *  unless the user opts in. Applies to project variables only — environment variables are
   *  always written without values (which environment's would it be?). The project's Base URL
   *  is always written — it is project configuration, not a variable. */
  includeVariableValues: boolean
}

/** Fetches everything `buildPostmanCollection` needs for one project. */
export async function loadPostmanExportSource(project: Project): Promise<PostmanExportSource> {
  const [folders, endpoints, variables, environments] = await Promise.all([
    listFolders(project.id),
    listEndpoints(project.id),
    listProjectVariables(project.id),
    listEnvironments(project.id),
  ])
  const [examples, environmentVariables] = await Promise.all([
    Promise.all(endpoints.map((e) => listExamples(e.id))),
    Promise.all(environments.map((env) => listEnvironmentVariables(env.id))),
  ])
  const examplesByEndpoint = Object.fromEntries(endpoints.map((e, i) => [e.id, examples[i]]))
  const environmentVariableKeys = [...new Set(environmentVariables.flat().map((v) => v.key))]
  return { project, folders, endpoints, examplesByEndpoint, variables, environmentVariableKeys }
}

// ── Auth ──────────────────────────────────────────────────────────────────────

function authEntries(values: Record<string, string>): PostmanAuthEntry[] {
  return Object.entries(values).map(([key, value]) => ({ key, value, type: 'string' }))
}

/** Maps an app auth type/config onto a Postman auth block, mirroring what
 *  `authInjector.ts` actually sends (legacy variable-name fields included). `undefined`
 *  for 'inherit', which in Postman is simply the absence of an `auth` block. */
export function toPostmanAuth(authType: EndpointAuthType, rawConfig: AuthConfig | null): PostmanAuth | undefined {
  if (authType === 'inherit') return undefined
  if (authType === 'none') return { type: 'noauth' }
  const config = migrateAuthConfig(rawConfig, authType)

  if (authType === 'bearer') {
    const token = config.token ?? `{{${config.tokenVariable ?? 'token'}}}`
    const scheme = config.scheme?.trim() || 'Bearer'
    // Postman's Bearer auth always sends `Bearer` — a custom scheme (`Token`, `ApiKey`)
    // is sent as the whole Authorization header value instead.
    if (scheme !== 'Bearer') {
      return {
        type: 'apikey',
        apikey: authEntries({ key: 'Authorization', value: `${scheme} ${token}`, in: 'header' }),
      }
    }
    return { type: 'bearer', bearer: authEntries({ token }) }
  }

  if (authType === 'basic') {
    const credentials = config.username
      ? { username: config.username, password: config.password ?? '' }
      : { username: `{{${config.usernameVariable ?? 'username'}}}`, password: `{{${config.passwordVariable ?? 'password'}}}` }
    return { type: 'basic', basic: authEntries(credentials) }
  }

  if (authType === 'oauth2') {
    // ADR 026 §9. The secret is written as stored, like a Basic password: a `{{var}}` stays a
    // reference, a literal goes into the file. `tokenName` carries the token variable so the
    // importer can read it back. Authorization Code is always PKCE (S256) in the app.
    const isAuthCode = config.grant_type === 'authorization_code'
    const values: Record<string, string> = {
      grant_type: isAuthCode ? 'authorization_code_with_pkce' : 'client_credentials',
      ...(isAuthCode ? { authUrl: config.auth_url ?? '', challengeAlgorithm: 'S256' } : {}),
      accessTokenUrl: config.token_url ?? '',
      clientId: config.client_id ?? '',
      clientSecret: config.client_secret ?? '',
      client_authentication: (config.client_auth ?? 'basic') === 'body' ? 'body' : 'header',
      headerPrefix: config.scheme?.trim() || 'Bearer',
      addTokenTo: 'header',
      tokenName: oauth2TokenVariable(config),
    }
    if (config.scope) values.scope = config.scope
    return { type: 'oauth2', oauth2: authEntries(values) }
  }

  // api_key: `keyVariable` is a bare variable name (legacy) or a `{{name}}` template.
  const raw = config.keyVariable ?? 'api_key'
  const value = raw.includes('{{') ? raw : `{{${raw}}}`
  const inQuery = config.keyLocation === 'query'
  return {
    type: 'apikey',
    apikey: authEntries({
      key: inQuery ? (config.keyParamName ?? 'api_key') : (config.keyHeader ?? 'X-API-Key'),
      value,
      in: inQuery ? 'query' : 'header',
    }),
  }
}

// ── Requests ──────────────────────────────────────────────────────────────────

function isAbsoluteUrl(path: string): boolean {
  return /^https?:\/\//i.test(path)
}

function queryString(rows: Array<{ key: string; value: string }>): string {
  return rows.map((r) => `${r.key}=${r.value}`).join('&')
}

function buildUrl(endpoint: Endpoint, hasBaseUrl: boolean): PostmanUrl {
  const path = endpoint.path
  const absolute = isAbsoluteUrl(path)
  const prefix = hasBaseUrl && !absolute ? '{{baseUrl}}' : ''
  const joined = prefix && !path.startsWith('/') ? `${prefix}/${path}` : `${prefix}${path}`
  const query = (endpoint.query_params ?? [])
    .filter((q) => q.key.trim())
    .map((q) => ({ key: q.key, value: q.value, ...(q.enabled ? {} : { disabled: true }) }))
  const enabledQuery = query.filter((q) => !q.disabled)
  const pathParamKeys = extractPathParamKeys(path)

  const url: PostmanUrl = {
    raw: enabledQuery.length > 0 ? `${joined}${joined.includes('?') ? '&' : '?'}${queryString(enabledQuery)}` : joined,
  }
  if (!absolute) {
    if (prefix) url.host = [prefix]
    url.path = path.split('?')[0].split('/').filter(Boolean)
  }
  if (query.length > 0) url.query = query
  if (pathParamKeys.length > 0) {
    url.variable = pathParamKeys.map((key) => ({ key, value: endpoint.path_params?.[key] ?? '' }))
  }
  return url
}

function buildHeaders(endpoint: Endpoint): PostmanKeyValue[] {
  return (endpoint.headers ?? [])
    .filter((h) => h.key.trim())
    .map((h) => ({ key: h.key, value: h.value, ...(h.enabled ? {} : { disabled: true }) }))
}

// The app sends Form rows as a JSON object and Raw as-is, both as `application/json`
// unless a header says otherwise (`useExecuteRequest.ts`) — so both export as a raw JSON
// body, which Postman sends the same way. URL-encoded rows keep their own mode.
function buildBody(endpoint: Endpoint): PostmanBody | undefined {
  if (!BODY_METHODS.has(endpoint.method) || !endpoint.body?.trim()) return undefined
  if (endpoint.body_mode === 'urlencoded') {
    const rows = new URLSearchParams(endpoint.body)
    return { mode: 'urlencoded', urlencoded: [...rows].map(([key, value]) => ({ key, value })) }
  }
  return { mode: 'raw', raw: endpoint.body, options: { raw: { language: 'json' } } }
}

function buildExample(example: EndpointExample, fallback: PostmanRequest): PostmanResponse {
  const queryRows = Object.entries(example.request_query_params ?? {}).map(([key, value]) => ({ key, value }))
  const recordedUrl = example.request_url
  const url: PostmanUrl = recordedUrl
    ? { raw: recordedUrl, ...(queryRows.length > 0 && { query: queryRows }) }
    : fallback.url
  const header = Object.entries(example.request_headers ?? {}).map(([key, value]) => ({ key, value }))
  const body: PostmanBody | undefined = example.request_body
    ? { mode: 'raw', raw: JSON.stringify(example.request_body, null, 2), options: { raw: { language: 'json' } } }
    : undefined
  const hasResponseBody = example.response_body !== null

  return {
    name: example.name,
    originalRequest: {
      method: example.request_method ?? fallback.method,
      header,
      url,
      ...(body && { body }),
    },
    code: example.response_status_code ?? 200,
    ...(hasResponseBody && { _postman_previewlanguage: 'json' as const }),
    header: hasResponseBody ? [{ key: 'Content-Type', value: 'application/json' }] : [],
    body: hasResponseBody ? JSON.stringify(example.response_body, null, 2) : '',
  }
}

function buildRequestItem(endpoint: Endpoint, examples: EndpointExample[], hasBaseUrl: boolean): PostmanRequestItem {
  const auth = toPostmanAuth(endpoint.auth_type, endpoint.auth_config)
  const body = buildBody(endpoint)
  const request: PostmanRequest = {
    method: endpoint.method,
    header: buildHeaders(endpoint),
    url: buildUrl(endpoint, hasBaseUrl),
    ...(endpoint.description && { description: endpoint.description }),
    ...(body && { body }),
    ...(auth && { auth }),
  }
  return {
    name: endpoint.name ?? `${endpoint.method} ${endpoint.path}`,
    request,
    response: [...examples].sort((a, b) => a.order - b.order).map((ex) => buildExample(ex, request)),
  }
}

// ── Collection ────────────────────────────────────────────────────────────────

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order

export function buildPostmanCollection(source: PostmanExportSource, options: PostmanExportOptions): PostmanCollection {
  const { project, folders, endpoints, examplesByEndpoint, variables, environmentVariableKeys } = source
  const baseUrl = project.base_url?.trim() ?? ''
  const hasBaseUrl = baseUrl !== ''

  const knownFolderIds = new Set(folders.map((f) => f.id))
  // A folder or endpoint whose parent isn't in the list is placed at the root rather than lost.
  const parentOf = (id: string | null) => (id !== null && knownFolderIds.has(id) ? id : null)

  function itemsUnder(folderId: string | null): PostmanItem[] {
    const childFolders = folders
      .filter((f) => f.id !== folderId && parentOf(f.parent_id) === folderId)
      .sort(byOrder)
      .map((f): PostmanFolderItem => ({ name: f.name, item: itemsUnder(f.id) }))
    const requests = endpoints
      .filter((e) => parentOf(e.folder_id) === folderId)
      .sort(byOrder)
      .map((e) => buildRequestItem(e, examplesByEndpoint[e.id] ?? [], hasBaseUrl))
    return [...childFolders, ...requests]
  }

  // Environment variables are where an import puts a collection's variables (ADR 032), so
  // their names go back out as collection variables — always empty: values differ per
  // environment and may be secrets. A name a project variable already exports (any case)
  // isn't repeated.
  const projectVariables = variables.filter((v) => !isReservedBaseUrlKey(v.key))
  const exportedKeys = new Set(projectVariables.map((v) => v.key.toLowerCase()))
  const environmentOnlyKeys = environmentVariableKeys.filter((key) => {
    const lower = key.toLowerCase()
    if (isReservedBaseUrlKey(key) || exportedKeys.has(lower)) return false
    exportedKeys.add(lower)
    return true
  })

  const projectAuth = project.default_auth_type === 'inherit' || project.default_auth_type === 'none'
    ? undefined
    : toPostmanAuth(project.default_auth_type, project.default_auth_config as AuthConfig | null)

  return {
    info: {
      name: project.name,
      ...(project.description && { description: project.description }),
      schema: POSTMAN_V21_SCHEMA,
    },
    item: itemsUnder(null),
    ...(projectAuth && { auth: projectAuth }),
    variable: [
      ...(hasBaseUrl ? [{ key: 'baseUrl', value: baseUrl }] : []),
      ...projectVariables.map((v) => ({ key: v.key, value: options.includeVariableValues ? (v.value ?? '') : '' })),
      ...environmentOnlyKeys.map((key) => ({ key, value: '' })),
    ],
  }
}

/** `My API` → `My API.postman_collection.json`, Postman's own export naming. */
export function postmanCollectionFileName(projectName: string): string {
  const safe = projectName.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'collection'
  return `${safe}.postman_collection.json`
}
