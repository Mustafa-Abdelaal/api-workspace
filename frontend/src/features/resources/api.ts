import { apiFetch } from '@/lib/api'
import type { Resource, CreateResourcePayload, UpdateResourcePayload, ResourceUsages } from '@/types/resource'

interface ResourceResponse {
  data: Resource
}

interface ResourceListResponse {
  data: Resource[]
}

interface ResourceUsagesResponse {
  data: ResourceUsages
}

export async function listResources(projectId: string): Promise<Resource[]> {
  const res = await apiFetch<ResourceListResponse>(`/projects/${projectId}/resources`)
  return res.data
}

export async function createResource(
  projectId: string,
  payload: CreateResourcePayload,
): Promise<Resource> {
  const res = await apiFetch<ResourceResponse>(`/projects/${projectId}/resources`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateResource(
  id: string,
  payload: UpdateResourcePayload,
): Promise<Resource> {
  const res = await apiFetch<ResourceResponse>(`/resources/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteResource(id: string): Promise<void> {
  await apiFetch<void>(`/resources/${id}`, { method: 'DELETE' })
}

export async function getResourceUsages(id: string): Promise<ResourceUsages> {
  const res = await apiFetch<ResourceUsagesResponse>(`/resources/${id}/usages`)
  return res.data
}
