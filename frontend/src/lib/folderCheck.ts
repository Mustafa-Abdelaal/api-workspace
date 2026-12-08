import type { QueryClient } from '@tanstack/react-query'
import { listFieldsForEndpoint, listFieldsForResource } from '@/features/fields/api'
import { fieldListForEndpointQueryKey, fieldListForResourceQueryKey } from '@/features/fields/queries/useFieldList'
import { buildExecutionRequest, type BuiltExecutionRequest } from '@/lib/buildExecutionRequest'
import { FIELD_STALE_TIME_MS } from '@/lib/constants'
import { validateDrift, type FieldsByResourceId } from '@/lib/driftValidator'
import { fillQuerySamples } from '@/lib/querySamples'
import { buildResponseRoot, withBuiltinFieldLists } from '@/lib/responseContract'
import { describeMissingHost, describeUnresolvedUrl, pickPathParams } from '@/lib/urlTokens'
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

/** What a folder check sends: the GET endpoints only. */
export function folderCheckTargets(folderId: string, folders: Folder[], endpoints: Endpoint[]): Endpoint[] {
  return endpointsInSidebarOrder(
    folderId,
    (parentId) => folders.filter((f) => f.parent_id === parentId),
    (id) => endpoints.filter((e) => e.folder_id === id),
  ).filter((e) => e.method === 'GET')
}

export interface FolderCheckRequestContext {
  scopes: Array<Record<string, string>>
  baseUrl: string
  inherited: InheritedAuth
  projectDefaultHeaders: ProjectDefaultHeader[]
  disabledProjectHeaderIds: string[]
}

/** The request an unedited endpoint tab would send: the saved query parameters (an empty one takes its
 *  contract sample), path values, headers and auth, plus the project's Base URL and default headers.
 *  A saved body is not built; `skipReason` keeps such an endpoint from being sent without it. */
export function buildFolderCheckRequest(endpoint: Endpoint, context: FolderCheckRequestContext): BuiltExecutionRequest {
  // A row with a null key or value can come from the server; the endpoint tab reads it as ''.
  const query = (endpoint.query_params ?? [])
    .filter((p) => (p.enabled ?? true) && (p.key ?? '').trim())
    .map((p) => `${p.key.trim()}=${p.value ?? ''}`)
    .join('&')
  const samples = new Map((endpoint.query_param_docs ?? []).flatMap((doc) => (doc.sample ? [[doc.key, doc.sample] as const] : [])))

  return buildExecutionRequest({
    method: 'GET',
    url: fillQuerySamples(query ? `${endpoint.path}?${query}` : endpoint.path, samples),
    pathParams: pickPathParams(endpoint.path, endpoint.path_params) ?? {},
    rawBody: null,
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
export function skipReason({ request, unresolvedKeys }: BuiltExecutionRequest, savedBody?: string | null): string | null {
  // The endpoint tab sends a GET's saved body; without it the reply would say nothing about the API.
  if (savedBody?.trim()) return 'has a body'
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
