import { listFolders } from '@/features/folders/api'
import { listEndpoints } from '@/features/endpoints/api'
import { listExamples } from '@/features/examples/api'
import { listEnvironmentVariables, listEnvironments, listProjectVariables } from '@/features/variables/api'
import { migrateAuthConfig, type AuthConfig } from '@/lib/authInjector'
import { oauth2TokenVariable } from '@/lib/oauth2'
import { BODY_METHODS } from '@/lib/constants'
import { parseBinaryBody, parseMultipartRows } from '@/lib/multipartBody'
import { buildSecretKeyTest, type SecretKeyTest } from '@/lib/secretVariables'
import { isReservedBaseUrlKey } from '@/lib/interpolation'
import { extractPathParamKeys, extractUrlTokens } from '@/lib/urlTokens'
import { maskedExamplePayload } from '@/lib/maskImportedExample'
import type { Endpoint, EndpointAuthType, HttpMethod } from '@/types/endpoint'
import type { EndpointExample } from '@/types/example'
import type { Folder } from '@/types/folder'
import type { Project } from '@/types/project'
import type { Environment, EnvironmentVariable, ProjectVariable } from '@/types/variable'

// Builds a Postman Collection v2.1 file, and one Postman environment file per environment,
// from a project, entirely client-side — the counterpart to `importPostman.ts`, which reads
// these files back into the same tree and environments.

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
  | { mode: 'file'; file: { src: string } }
  | { mode: 'formdata'; formdata: Array<PostmanKeyValue & { type: 'text' } | { key: string; type: 'file'; src: string; disabled?: boolean }> }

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
  _postman_previewlanguage?: PreviewLanguage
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

/** A Postman environment export (`<name>.postman_environment.json`). */
export interface PostmanEnvironmentFile {
  name: string
  values: Array<{ key: string; value: string; type: 'default' | 'secret'; enabled: true }>
  _postman_variable_scope: 'environment'
}

// ── Input ─────────────────────────────────────────────────────────────────────

export interface PostmanExportSource {
  project: Project
  folders: Folder[]
  endpoints: Endpoint[]
  /** Keyed by endpoint id; an endpoint with no entry has no examples. */
  examplesByEndpoint: Record<string, EndpointExample[]>
  variables: ProjectVariable[]
  /** The project's shared environments with their shared values — never the viewer's private
   *  `local` environment, and never anyone's personal overrides. */
  environments: PostmanExportEnvironment[]
}

export interface PostmanExportEnvironment {
  name: string
  variables: Array<{ key: string; value: string | null; is_secret?: boolean | null }>
}

export interface PostmanExportOptions {
  /** Off by default: their values stay out of the files unless the user opts in. Covers project and environment variables alike. The project's
   *  Base URL is always written — it is project configuration, not a variable. */
  includeVariableValues: boolean
  /** Off by default, and only with `includeVariableValues`: a variable whose name looks like a
   *  secret (switched to Secret, else a credential-looking name) is still written empty unless this is on too. */
  includeCredentialValues?: boolean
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
    Promise.all(environments.map((env) => (env.is_local ? Promise.resolve([]) : listEnvironmentVariables(env.id)))),
  ])
  const examplesByEndpoint = Object.fromEntries(endpoints.map((e, i) => [e.id, examples[i]]))
  return { project, folders, endpoints, examplesByEndpoint, variables, environments: exportedEnvironments(environments, environmentVariables) }
}

/** The shared environments only: the viewer's `local` one is private to them (ADR 037 §3). */
function exportedEnvironments(environments: Environment[], variables: EnvironmentVariable[][]): PostmanExportEnvironment[] {
  return environments.flatMap((env, i) => env.is_local
    ? []
    : [{ name: env.name, variables: variables[i].map((v) => ({ key: v.key, value: v.value, is_secret: v.is_secret })) }])
}

// ── Variable values ───────────────────────────────────────────────────────────

/** The Secret switches of the project's shared variables, falling back to the name guess. */
function exportSecretKeyTest(source: PostmanExportSource): SecretKeyTest {
  return buildSecretKeyTest(source.variables, ...source.environments.map((env) => env.variables))
}

/** Returns what a variable's value is written as: empty unless values were asked for, and
 *  empty for a secret (switched to Secret, else a credential-looking name) unless those were asked for too. A variable the Base URL
 *  template names (`{{apiHost}}`) is written like the Base URL itself — always, unless its name
 *  looks like a credential — so each environment file still says where its requests go. Unless
 *  credentials were asked for, such a host loses any `user:password@` it carries. */
function valueWriter(project: Project, options: PostmanExportOptions, isSecretKey: SecretKeyTest): (key: string, value: string | null) => string {
  const hostKeys = new Set(extractUrlTokens(project.base_url ?? '').vars.map((key) => key.toLowerCase()))
  const withCredentials = options.includeVariableValues && options.includeCredentialValues === true
  return (key, value) => {
    if (isSecretKey(key)) return withCredentials ? (value ?? '') : ''
    const isHost = hostKeys.has(key.toLowerCase())
    if (!options.includeVariableValues && !isHost) return ''
    return isHost && !withCredentials ? stripUserinfo(value ?? '') : (value ?? '')
  }
}

/** `https://user:pass@host/api` → `https://host/api`. */
function stripUserinfo(url: string): string {
  return url.replace(/^((?:[a-z][a-z0-9+.-]*:)?\/\/)?[^/?#@\s]+@/i, '$1')
}

// ── Auth ──────────────────────────────────────────────────────────────────────

/** A `{{variable}}` reference (or several) with nothing else typed around it: safe to write. */
const isVariableReference = (value: string) => value.replace(/\{\{[^{}]*\}\}/g, '').trim() === ''

/** A literal secret typed into an auth field is written only when credentials were asked for;
 *  a `{{variable}}` reference always stays, so the collection still says where the secret lives. */
const authSecret = (value: string, withCredentials: boolean) =>
  withCredentials || isVariableReference(value) ? value : ''

function authEntries(values: Record<string, string>): PostmanAuthEntry[] {
  return Object.entries(values).map(([key, value]) => ({ key, value, type: 'string' }))
}

/** Maps an app auth type/config onto a Postman auth block, mirroring what
 *  `authInjector.ts` actually sends (legacy variable-name fields included). `undefined`
 *  for 'inherit', which in Postman is simply the absence of an `auth` block. A literal token,
 *  password or client secret is written empty unless `withCredentials`; a `{{var}}` stays. */
export function toPostmanAuth(authType: EndpointAuthType, rawConfig: AuthConfig | null, withCredentials = false): PostmanAuth | undefined {
  if (authType === 'inherit') return undefined
  if (authType === 'none') return { type: 'noauth' }
  const config = migrateAuthConfig(rawConfig, authType)

  if (authType === 'bearer') {
    const token = authSecret(config.token ?? `{{${config.tokenVariable ?? 'token'}}}`, withCredentials)
    const scheme = config.scheme?.trim() || 'Bearer'
    // Postman's Bearer auth always sends `Bearer` — a custom scheme (`Token`, `ApiKey`)
    // is sent as the whole Authorization header value instead.
    if (scheme !== 'Bearer') {
      return {
        type: 'apikey',
        apikey: authEntries({ key: 'Authorization', value: token === '' ? '' : `${scheme} ${token}`, in: 'header' }),
      }
    }
    return { type: 'bearer', bearer: authEntries({ token }) }
  }

  if (authType === 'basic') {
    const credentials = config.username
      ? { username: config.username, password: authSecret(config.password ?? '', withCredentials) }
      : { username: `{{${config.usernameVariable ?? 'username'}}}`, password: `{{${config.passwordVariable ?? 'password'}}}` }
    return { type: 'basic', basic: authEntries(credentials) }
  }

  if (authType === 'oauth2') {
    // ADR 026 §9. The secret is written like a Basic password: a `{{var}}` stays a
    // reference, a literal goes into the file only when credentials were asked for. `tokenName` carries the token variable so the
    // importer can read it back. Authorization Code is always PKCE (S256) in the app.
    const isAuthCode = config.grant_type === 'authorization_code'
    const values: Record<string, string> = {
      grant_type: isAuthCode ? 'authorization_code_with_pkce' : 'client_credentials',
      ...(isAuthCode ? { authUrl: config.auth_url ?? '', challengeAlgorithm: 'S256' } : {}),
      accessTokenUrl: config.token_url ?? '',
      clientId: config.client_id ?? '',
      clientSecret: authSecret(config.client_secret ?? '', withCredentials),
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

/** A turned-off `Content-Type: multipart/form-data` header: the Postman import's mark on a
 *  form-data body it brought in as x-www-form-urlencoded (`importPostman.ts` `extractHeaderRows`). */
function hasImportedMultipartHeader(endpoint: Endpoint): boolean {
  return (endpoint.headers ?? []).some((h) =>
    !h.enabled && h.key.trim().toLowerCase() === 'content-type' && /multipart\/form-data/i.test(h.value))
}

// The app sends Form rows as a JSON object and Raw as-is, both as `application/json`
// unless a header says otherwise (`useExecuteRequest.ts`) — so both export as a raw JSON
// body, which Postman sends the same way. URL-encoded rows keep their own mode, except
// rows the import brought in from a Postman form-data body, which go back out as form-data
// so the request reaches its server the way it did from Postman.
function buildBody(endpoint: Endpoint): PostmanBody | undefined {
  if (!BODY_METHODS.has(endpoint.method) || !endpoint.body?.trim()) return undefined
  // A Binary body goes out as Postman's file mode, naming the file it last had (never its bytes).
  if (endpoint.body_mode === 'binary') return { mode: 'file', file: { src: parseBinaryBody(endpoint.body).fileName ?? '' } }
  if (endpoint.body_mode === 'multipart') {
    // Form-data rows go back out as Postman form-data; a File row names the file it last had (never its bytes).
    const rows = parseMultipartRows(endpoint.body) ?? []
    return {
      mode: 'formdata',
      formdata: rows.map((r) => (r.kind === 'file'
        ? { key: r.key, type: 'file' as const, src: r.fileName ?? '', ...(r.enabled ? {} : { disabled: true }) }
        : { key: r.key, value: r.value, type: 'text' as const, ...(r.enabled ? {} : { disabled: true }) })),
    }
  }
  if (endpoint.body_mode === 'urlencoded') {
    const rows = [...new URLSearchParams(endpoint.body)]
    if (hasImportedMultipartHeader(endpoint)) {
      return { mode: 'formdata', formdata: rows.map(([key, value]) => ({ key, value, type: 'text' as const })) }
    }
    return { mode: 'urlencoded', urlencoded: rows.map(([key, value]) => ({ key, value })) }
  }
  return { mode: 'raw', raw: endpoint.body, options: { raw: { language: 'json' } } }
}

type PreviewLanguage = 'json' | 'html' | 'xml' | 'text'

/** Postman's body preview for a text example, from its saved `Content-Type` (UX-examples-text-headers). */
function textPreviewLanguage(headers: Record<string, string> | null): PreviewLanguage {
  const contentType = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === 'content-type')?.[1]?.toLowerCase() ?? ''
  if (contentType.includes('json')) return 'json'
  if (contentType.includes('html')) return 'html'
  if (contentType.includes('xml')) return 'xml'
  return 'text'
}

/** `example` masked with the rules Save as Example and the Postman import store examples with, for an export
 *  without credentials: an example saved before those rules (an earlier plain import) may still hold a literal
 *  token. An example already stored masked comes out unchanged. A contract-generated one holds spec sample
 *  values, not anything sent, and is left as is so its sample fields aren't blanked. */
function exportedExample(example: EndpointExample, withCredentials: boolean): EndpointExample {
  if (withCredentials || example.generated) return example
  const masked = maskedExamplePayload({
    name: example.name,
    statusCode: example.response_status_code ?? 200,
    responseBody: example.response_body,
    responseHeaders: example.response_headers,
    responseBodyText: example.response_body_text,
    requestMethod: example.request_method as HttpMethod | null,
    requestUrl: example.request_url,
    requestHeaders: example.request_headers,
    requestQueryParams: example.request_query_params,
    requestBody: example.request_body,
  })
  return {
    ...example,
    request_url: masked.request_url ?? null,
    request_headers: masked.request_headers ?? null,
    request_query_params: masked.request_query_params ?? null,
    request_body: masked.request_body ?? null,
    response_headers: masked.response_headers ?? null,
    response_body: masked.response_body ?? null,
    response_body_text: masked.response_body_text ?? null,
  }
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
  const hasJsonBody = example.response_body !== null
  const textBody = hasJsonBody ? null : example.response_body_text
  // Saved headers are written as saved; an example from before they were kept gets the JSON
  // Content-Type its body implies.
  const responseHeader = example.response_headers
    ? Object.entries(example.response_headers).map(([key, value]) => ({ key, value: value ?? '' }))
    : hasJsonBody ? [{ key: 'Content-Type', value: 'application/json' }] : []
  const previewLanguage = hasJsonBody ? 'json' : textBody ? textPreviewLanguage(example.response_headers) : null

  return {
    name: example.name,
    originalRequest: {
      method: example.request_method ?? fallback.method,
      header,
      url,
      ...(body && { body }),
    },
    code: example.response_status_code ?? 200,
    ...(previewLanguage && { _postman_previewlanguage: previewLanguage }),
    header: responseHeader,
    body: hasJsonBody ? JSON.stringify(example.response_body, null, 2) : (textBody ?? ''),
  }
}

function buildRequestItem(endpoint: Endpoint, examples: EndpointExample[], hasBaseUrl: boolean, withCredentials: boolean): PostmanRequestItem {
  const auth = toPostmanAuth(endpoint.auth_type, endpoint.auth_config, withCredentials)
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
    response: [...examples].sort((a, b) => a.order - b.order).map((ex) => buildExample(exportedExample(ex, withCredentials), request)),
  }
}

// ── Collection ────────────────────────────────────────────────────────────────

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order

export function buildPostmanCollection(source: PostmanExportSource, options: PostmanExportOptions): PostmanCollection {
  const { project, folders, endpoints, examplesByEndpoint, variables, environments } = source
  const baseUrl = project.base_url?.trim() ?? ''
  const hasBaseUrl = baseUrl !== ''
  const withCredentials = options.includeVariableValues && options.includeCredentialValues === true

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
      .map((e) => buildRequestItem(e, examplesByEndpoint[e.id] ?? [], hasBaseUrl, withCredentials))
    return [...childFolders, ...requests]
  }

  // Environment variables are where an import puts a collection's variables (ADR 032), so
  // their names go back out as collection variables. A name a project variable already
  // exports (any case) isn't repeated. Each environment's values go in its own environment
  // file; the collection carries a value only when every environment holds the same one and
  // the name doesn't look like a credential (ADR 032, export amendment 2026-10-22).
  const isSecretKey = exportSecretKeyTest(source)
  const exportedValue = valueWriter(project, options, isSecretKey)
  const projectVariables = variables.filter((v) => !isReservedBaseUrlKey(v.key))
  const exportedKeys = new Set(projectVariables.map((v) => v.key.toLowerCase()))
  const environmentOnlyKeys = environments.flatMap((env) => env.variables.map((v) => v.key)).filter((key) => {
    const lower = key.toLowerCase()
    if (isReservedBaseUrlKey(key) || exportedKeys.has(lower)) return false
    exportedKeys.add(lower)
    return true
  })

  const projectAuth = project.default_auth_type === 'inherit' || project.default_auth_type === 'none'
    ? undefined
    : toPostmanAuth(project.default_auth_type, project.default_auth_config as AuthConfig | null, withCredentials)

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
      ...projectVariables.map((v) => ({ key: v.key, value: exportedValue(v.key, v.value) })),
      ...environmentOnlyKeys.map((key) => ({ key, value: exportedValue(key, sharedEnvironmentValue(key, environments, isSecretKey)) })),
    ],
  }
}

/** The value every environment holds for `key` (any case), when they all hold the same,
 *  non-empty one and the name doesn't look like a credential; `null` otherwise. */
function sharedEnvironmentValue(key: string, environments: PostmanExportEnvironment[], isSecretKey: SecretKeyTest): string | null {
  if (isSecretKey(key)) return null
  const lower = key.toLowerCase()
  const values = environments.map((env) => env.variables.find((v) => v.key.toLowerCase() === lower)?.value ?? '')
  return values.length > 0 && values[0] !== '' && values.every((v) => v === values[0]) ? values[0] : null
}

// ── Environments ──────────────────────────────────────────────────────────────

/** One Postman environment file per shared environment, holding its own values under the same
 *  rules as the collection's (`valueWriter`). A secret (switched to Secret, else a credential-looking name) is typed `secret`, so
 *  Postman masks it and Postboy's import keeps its value private to whoever imports it. */
export function buildPostmanEnvironments(source: PostmanExportSource, options: PostmanExportOptions): PostmanEnvironmentFile[] {
  const isSecretKey = exportSecretKeyTest(source)
  const exportedValue = valueWriter(source.project, options, isSecretKey)
  return source.environments.map((env) => ({
    name: env.name,
    values: env.variables
      .filter((v) => v.key.trim() && !isReservedBaseUrlKey(v.key))
      .map((v) => ({
        key: v.key,
        value: exportedValue(v.key, v.value),
        type: isSecretKey(v.key) ? 'secret' as const : 'default' as const,
        enabled: true as const,
      })),
    _postman_variable_scope: 'environment',
  }))
}

function safeFileName(name: string, fallback: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || fallback
}

/** `My API` → `My API.postman_collection.json`, Postman's own export naming. */
export function postmanCollectionFileName(projectName: string): string {
  return `${safeFileName(projectName, 'collection')}.postman_collection.json`
}

/** `Staging` → `Staging.postman_environment.json`, Postman's own export naming. */
export function postmanEnvironmentFileName(environmentName: string): string {
  return `${safeFileName(environmentName, 'environment')}.postman_environment.json`
}
