import { apiFetch } from '@/lib/api'
import type { Field, CreateFieldPayload, UpdateFieldPayload } from '@/types/field'

interface FieldResponse {
  data: Field
}

interface FieldListResponse {
  data: Field[]
}

interface BatchFieldListResponse {
  data: Field[]
}

export async function listFieldsForDTO(dtoId: string): Promise<Field[]> {
  const res = await apiFetch<FieldListResponse>(`/dtos/${dtoId}/fields`)
  return res.data
}

export async function listFieldsForResource(resourceId: string): Promise<Field[]> {
  const res = await apiFetch<FieldListResponse>(`/resources/${resourceId}/fields`)
  return res.data
}

export async function listFieldsForEndpoint(endpointId: string): Promise<Field[]> {
  const res = await apiFetch<FieldListResponse>(`/endpoints/${endpointId}/response-fields`)
  return res.data
}

export async function createFieldForEndpoint(
  endpointId: string,
  payload: CreateFieldPayload,
): Promise<Field> {
  const res = await apiFetch<FieldResponse>(`/endpoints/${endpointId}/response-fields`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function createBatchFieldsForEndpoint(
  endpointId: string,
  fields: CreateFieldPayload[],
): Promise<Field[]> {
  const res = await apiFetch<BatchFieldListResponse>(`/endpoints/${endpointId}/response-fields/batch`, {
    method: 'POST',
    body: JSON.stringify({ fields }),
  })
  return res.data
}

export async function createFieldForDTO(
  dtoId: string,
  payload: CreateFieldPayload,
): Promise<Field> {
  const res = await apiFetch<FieldResponse>(`/dtos/${dtoId}/fields`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function createFieldForResource(
  resourceId: string,
  payload: CreateFieldPayload,
): Promise<Field> {
  const res = await apiFetch<FieldResponse>(`/resources/${resourceId}/fields`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function createBatchFieldsForResource(
  resourceId: string,
  fields: CreateFieldPayload[],
): Promise<Field[]> {
  const res = await apiFetch<BatchFieldListResponse>(`/resources/${resourceId}/fields/batch`, {
    method: 'POST',
    body: JSON.stringify({ fields }),
  })
  return res.data
}

export async function createBatchFieldsForDTO(
  dtoId: string,
  fields: CreateFieldPayload[],
): Promise<Field[]> {
  const res = await apiFetch<BatchFieldListResponse>(`/dtos/${dtoId}/fields/batch`, {
    method: 'POST',
    body: JSON.stringify({ fields }),
  })
  return res.data
}

export async function updateField(id: string, payload: UpdateFieldPayload): Promise<Field> {
  const res = await apiFetch<FieldResponse>(`/fields/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteField(id: string): Promise<void> {
  await apiFetch<void>(`/fields/${id}`, { method: 'DELETE' })
}
