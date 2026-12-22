import type { QueryClient } from '@tanstack/react-query'
import { listFieldsForEndpoint, listFieldsForResource } from '@/features/fields/api'
import { fieldListForEndpointQueryKey, fieldListForResourceQueryKey } from '@/features/fields/queries/useFieldList'
import { buildExecutionRequest, type BuiltExecutionRequest } from '@/lib/buildExecutionRequest'
import { FIELD_STALE_TIME_MS } from '@/lib/constants'
import { validateDrift, type FieldsByResourceId } from '@/lib/driftValidator'
import { fillQuerySamples } from '@/lib/querySamples'
import { buildResponseRoot, withBuiltinFieldLists } from '@/lib/responseContract'
import { isPrivateHost } from '@/lib/urlUtils'
import { describeMissingHost, describeUnresolvedUrl, pickPathParams } from '@/lib/urlTokens'
import { openingBodyMode, parseJsonBodyToFormRows, formRowsToObject } from '@/lib/serializeBody'
import { parseFormBody } from '@/lib/parseCurl'
import type { InheritedAuth } from '@/lib/authAreas'
import type { DriftViolation, DriftViolationType } from '@/types/drift'
import type { Endpoint, HttpMethod } from '@/types/endpoint'
import type { ExecutionResponse } from '@/types/execution'
import type { Field } from '@/types/field'
import type { Folder } from '@/types/folder'
import type { ProjectDefaultHeader } from '@/types/project'

/** What one endpoint of a folder check came to. Holds a status and field or variable names only,
 *  never a body or a sent header. A `failed` status of 0 means no response arrived. */
export type FolderCheckOutcome =
  | { kind: 'passed' }
  | { kind: 'unchecked' }
  | { kind: 'drift'; detail: string }
  | { kind: 'failed'; status: number }
  | { kind: 'skipped'; reason: string }

export interface FolderCheckResult {
  endpointId: string
  method: HttpMethod
  path: string
  outcome: FolderCheckOutcome
}

/** One tab per folder: opening the check again focuses it. */
export function folderCheckTabId(folderId: string): string {
  return `folder-check:${folderId}`
}

/** One tab per project: opening the check again focuses it and reruns it. */
export function projectCheckTabId(projectId: string): string {
  return `folder-check:project:${projectId}`
}

/** A folder's endpoints and every subfolder's, in the order the sidebar draws them: each folder's
 *  subfolders first, then its own endpoints. */
export function endpointsInSidebarOrder(
  folderId: string,
  childrenOf: (parentId: string) => Folder[],
  endpointsInFolder: (folderId: string) => Endpoint[],
): Endpoint[] {
  const own = [...endpointsInFolder(folderId)].sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at))
  const subfolders = [...childrenOf(folderId)].sort((a, b) => a.order - b.order)
  return [...subfolders.flatMap((f) => endpointsInSidebarOrder(f.id, childrenOf, endpointsInFolder)), ...own]
}

/** What a check sends: the GET endpoints only. A null folder means the whole project — its root
 *  folders (each with its subfolders first), then its root endpoints. */
export function folderCheckTargets(folderId: string | null, folders: Folder[], endpoints: Endpoint[]): Endpoint[] {
  const childrenOf = (parentId: string) => folders.filter((f) => f.parent_id === parentId)
  const endpointsInFolder = (id: string) => endpoints.filter((e) => e.folder_id === id)
  const targets =
    folderId === null
      ? [
          ...folders
            .filter((f) => f.parent_id === null)
            .sort((a, b) => a.order - b.order)
            .flatMap((f) => endpointsInSidebarOrder(f.id, childrenOf, endpointsInFolder)),
          ...endpoints
            .filter((e) => e.folder_id === null)
            .sort((a, b) => a.order - b.order || a.created_at.localeCompare(b.created_at)),
        ]
      : endpointsInSidebarOrder(folderId, childrenOf, endpointsInFolder)
  return targets.filter((e) => e.method === 'GET')
}

export interface FolderCheckRequestContext {
  scopes: Array<Record<string, string>>
  baseUrl: string
  inherited: InheritedAuth
  projectDefaultHeaders: ProjectDefaultHeader[]
  disabledProjectHeaderIds: string[]
}

/** The request an unedited endpoint tab would send: the saved query parameters (an empty one takes its
 *  contract sample), path values, headers and auth, plus the project's Base URL and default headers,
 *  and the saved body exactly as the endpoint tab would send it. A body the tab can't send stays
 *  unbuilt (`rawBody`/`urlencodedRows` null) and `skipReason` keeps the endpoint from being checked. */
export function buildFolderCheckRequest(endpoint: Endpoint, context: FolderCheckRequestContext): BuiltExecutionRequest {
  // A row with a null key or value can come from the server; the endpoint tab reads it as ''.
  const query = (endpoint.query_params ?? [])
    .filter((p) => (p.enabled ?? true) && (p.key ?? '').trim())
    .map((p) => `${p.key.trim()}=${p.value ?? ''}`)
    .join('&')
  const samples = new Map((endpoint.query_param_docs ?? []).flatMap((doc) => (doc.sample ? [[doc.key, doc.sample] as const] : [])))

  const mode = openingBodyMode(endpoint.body_mode, endpoint.body)
  let rawBody: string | null = null
  let urlencodedRows: Array<{ key: string; value: string }> | null = null
  let defaultContentType: string | undefined
  if (mode === 'form') {
    const object = formRowsToObject(parseJsonBodyToFormRows(endpoint.body ?? '') ?? [])
    if (Object.keys(object).length > 0) rawBody = JSON.stringify(object)
  } else if (mode === 'raw') {
    rawBody = (endpoint.body ?? '').trim() ? endpoint.body : null
  } else if (mode === 'urlencoded') {
    const rows = parseFormBody(endpoint.body ?? '').filter((r) => r.key.trim())
    if (rows.length > 0) {
      urlencodedRows = rows
      defaultContentType = 'application/x-www-form-urlencoded'
    }
  }

  return buildExecutionRequest({
    method: 'GET',
    url: fillQuerySamples(query ? `${endpoint.path}?${query}` : endpoint.path, samples),
    pathParams: pickPathParams(endpoint.path, endpoint.path_params) ?? {},
    rawBody,
    urlencodedRows,
    defaultContentType,
    explicitHeaders: (endpoint.headers ?? [])
      .filter((h) => (h.enabled ?? true) && (h.key ?? '').trim())
      .map((h) => ({ key: h.key.trim(), value: h.value ?? '' })),
    scopes: context.scopes,
    authType: endpoint.auth_type,
    authConfig: endpoint.auth_config,
    projectDefaultAuthType: context.inherited.authType,
    projectDefaultAuthConfig: context.inherited.authConfig,
    projectDefaultHeaders: context.projectDefaultHeaders,
    disabledProjectHeaderIds: context.disabledProjectHeaderIds,
    baseUrl: context.baseUrl,
  })
}

/** Why a built request must not be sent, or null when it can be. */
export function skipReason({ request, unresolvedKeys }: BuiltExecutionRequest, heldBack?: boolean): string | null {
  // A saved body the endpoint tab can't send keeps the endpoint from being checked at all.
  if (heldBack) return 'has a body'
  // `:id` and `{id}` are shown by their name.
  const names = unresolvedKeys.map((key) => key.replace(/^[:{]+|}+$/g, ''))
  if (names.length === 0 && describeUnresolvedUrl(request.url)) {
    // An unresolved `{{var}}` in the Base URL is not among the builder's keys.
    names.push(...Array.from(request.url.matchAll(/\{+\s*([^{}]+?)\s*}+/g), (match) => match[1]))
    if (names.length === 0) return 'invalid URL'
  }
  if (names.length > 0) return `no value for ${[...new Set(names)].join(', ')}`
  return describeMissingHost(request.url) ? 'no Base URL' : null
}

/** True when a saved GET body must not be sent: files are never kept, an untyped body other than
 *  `{}` sends nothing, and a body the browser can't send on a private host stays skipped too. */
export function holdsBackBody(endpoint: Endpoint, built: BuiltExecutionRequest, desktopSendsGetBody: boolean): boolean {
  const body = endpoint.body ?? ''
  const hasBody = body.trim() !== ''
  // Form-data and Binary bodies hold files, which are never kept.
  if (hasBody && (endpoint.body_mode === 'multipart' || endpoint.body_mode === 'binary')) return true
  // No stored body type: the tab sends nothing, so only a `{}` body is checked without a body.
  if (hasBody && endpoint.body_mode == null && body.trim() !== '{}') return true
  // A GET with a body the browser can't send directly: no desktop sender and a private/local host.
  if (built.request.body !== null && !desktopSendsGetBody && isPrivateHost(toHttpUrl(built.request.url))) return true
  return false
}

/** `isPrivateHost` needs a scheme; add `http://` when the URL has none. */
function toHttpUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `http://${url}`
}

export interface ResponseContract {
  rootFields: Field[]
  fieldsByResourceId: FieldsByResourceId
}

/** `useResourceFieldTree`'s depth: the linked Resource plus three levels of nested ones. */
const NESTED_RESOURCE_DEPTH = 3

/** The endpoint's response contract, loaded outside React through the same query cache the endpoint tab
 *  reads. Null when no Resource is linked; throws when part of it can't be loaded. */
export async function loadResponseContract(queryClient: QueryClient, endpoint: Endpoint): Promise<ResponseContract | null> {
  const resourceId = endpoint.resource_id
  if (!resourceId) return null

  const fetchResource = (id: string) =>
    queryClient.fetchQuery({
      queryKey: fieldListForResourceQueryKey(id),
      queryFn: () => listFieldsForResource(id),
      staleTime: FIELD_STALE_TIME_MS,
    })
  const [resourceFields, extraFields] = await Promise.all([
    fetchResource(resourceId),
    queryClient.fetchQuery({
      queryKey: fieldListForEndpointQueryKey(endpoint.id),
      queryFn: () => listFieldsForEndpoint(endpoint.id),
      staleTime: FIELD_STALE_TIME_MS,
    }),
  ])

  const fieldsByResourceId: FieldsByResourceId = new Map([[resourceId, resourceFields]])
  let lists: Field[][] = [resourceFields, extraFields]
  for (let depth = 0; depth < NESTED_RESOURCE_DEPTH; depth++) {
    const ids = [...new Set(lists.flat().flatMap((f) => (f.resource_id && !fieldsByResourceId.has(f.resource_id) ? [f.resource_id] : [])))]
    if (ids.length === 0) break
    lists = await Promise.all(ids.map(fetchResource))
    ids.forEach((id, i) => fieldsByResourceId.set(id, lists[i]))
  }

  const rootFields = buildResponseRoot(endpoint, resourceFields, extraFields)
  return rootFields ? { rootFields, fieldsByResourceId: withBuiltinFieldLists(fieldsByResourceId) } : null
}

const VIOLATION_LABELS: Record<DriftViolationType, string> = {
  missing_required: 'missing',
  type_mismatch: 'wrong type',
  nullable_violation: 'null',
  enum_breach: 'unknown value',
  not_an_object: 'not an object',
}

/** Field names grouped by what is wrong, list items counted once: `missing: data[].currency`. */
export function describeViolations(violations: DriftViolation[]): string {
  const byType = new Map<DriftViolationType, Set<string>>()
  for (const { type, key } of violations) {
    const names = byType.get(type) ?? new Set<string>()
    names.add(key.replace(/\[\d+]/g, '[]'))
    byType.set(type, names)
  }
  return Array.from(byType, ([type, names]) => `${VIOLATION_LABELS[type]}: ${[...names].join(', ')}`).join(' · ')
}

/** A reply that isn't 2xx is a failure; a 2xx one is checked against the contract when it can be (a
 *  body that isn't JSON can't, as on the endpoint tab). */
export function folderCheckOutcome(response: ExecutionResponse, contract: ResponseContract | null): FolderCheckOutcome {
  if (response.status < 200 || response.status >= 300) return { kind: 'failed', status: response.status }
  if (!contract) return { kind: 'unchecked' }

  let body: unknown
  try {
    body = JSON.parse(response.body)
  } catch {
    return { kind: 'unchecked' }
  }
  const violations = validateDrift(contract.rootFields, body, contract.fieldsByResourceId)
  return violations.length > 0 ? { kind: 'drift', detail: describeViolations(violations) } : { kind: 'passed' }
}
