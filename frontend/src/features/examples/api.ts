import { apiFetch } from '@/lib/api'
import type { EndpointExample, CreateExamplePayload, UpdateExamplePayload } from '@/types/example'

interface ExampleResponse {
  data: EndpointExample
}

interface ExampleListResponse {
  data: EndpointExample[]
}

export async function listExamples(endpointId: string): Promise<EndpointExample[]> {
  const res = await apiFetch<ExampleListResponse>(`/endpoints/${endpointId}/examples`)
  return res.data
}

export async function createExample(
  endpointId: string,
  payload: CreateExamplePayload,
): Promise<EndpointExample> {
  const res = await apiFetch<ExampleResponse>(`/endpoints/${endpointId}/examples`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateExample(
  id: string,
  payload: UpdateExamplePayload,
): Promise<EndpointExample> {
  const res = await apiFetch<ExampleResponse>(`/examples/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteExample(id: string): Promise<void> {
  await apiFetch<void>(`/examples/${id}`, { method: 'DELETE' })
}
