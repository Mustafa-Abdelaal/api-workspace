import { apiFetch } from '@/lib/api'
import type { Endpoint, CreateEndpointPayload, UpdateEndpointPayload } from '@/types/endpoint'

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
