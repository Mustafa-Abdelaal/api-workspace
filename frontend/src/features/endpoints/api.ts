import { apiFetch } from '@/lib/api'
import type { Endpoint, EndpointAuthType, CreateEndpointPayload, UpdateEndpointPayload } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'
import type { EndpointSourceContract } from '@/types/sourceEnvironments'

interface EndpointResponse {
  data: Endpoint
}

interface EndpointListResponse {
  data: Endpoint[]
}

export async function listEndpoints(projectId: string): Promise<Endpoint[]> {
  const res = await apiFetch<EndpointListResponse>(`/projects/${projectId}/endpoints`)
  return res.data
}

export async function createEndpoint(
  projectId: string,
  payload: CreateEndpointPayload,
): Promise<Endpoint> {
  const res = await apiFetch<EndpointResponse>(`/projects/${projectId}/endpoints`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateEndpoint(
  id: string,
  payload: UpdateEndpointPayload,
): Promise<Endpoint> {
  const res = await apiFetch<EndpointResponse>(`/endpoints/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteEndpoint(id: string): Promise<void> {
  await apiFetch<void>(`/endpoints/${id}`, { method: 'DELETE' })
}

export async function duplicateEndpoint(id: string): Promise<Endpoint> {
  const res = await apiFetch<EndpointResponse>(`/endpoints/${id}/duplicate`, { method: 'POST' })
  return res.data
}

export async function bulkUpdateEndpointAuth(
  projectId: string,
  payload: { endpoint_ids: string[]; auth_type: EndpointAuthType; auth_config?: AuthConfig | null },
): Promise<Endpoint[]> {
  const res = await apiFetch<EndpointListResponse>(`/projects/${projectId}/endpoints/bulk-auth`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.data
}

/** The endpoint as each stored Source Sync contract that has its key holds it (ADR 031 §6), most
 *  recently synced first. */
export async function getEndpointSourceEnvironments(id: string): Promise<EndpointSourceContract[]> {
  const res = await apiFetch<{ data: EndpointSourceContract[] }>(`/endpoints/${id}/source-environments`)
  return res.data
}
