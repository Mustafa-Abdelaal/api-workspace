import { apiFetch, ApiError } from '@/lib/api'
import type { RequestDTO, ProjectDTOListItem, CreateDTOPayload, UpdateDTOPayload } from '@/types/dto'

interface DTOResponse {
  data: RequestDTO
}

interface DTOListResponse {
  data: ProjectDTOListItem[]
}

/**
 * Fetch the DTO for an endpoint. Returns `null` when no DTO exists (404)
 * rather than propagating an error — the UI treats "no DTO" as empty state.
 */
export async function listProjectDTOs(projectId: string): Promise<ProjectDTOListItem[]> {
  const res = await apiFetch<DTOListResponse>(`/projects/${projectId}/dtos`)
  return res.data
}

export async function getDTOForEndpoint(endpointId: string): Promise<RequestDTO | null> {
  try {
    const res = await apiFetch<DTOResponse>(`/endpoints/${endpointId}/dto`)
    return res.data
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export async function createDTO(
  endpointId: string,
  payload: CreateDTOPayload,
): Promise<RequestDTO> {
  const res = await apiFetch<DTOResponse>(`/endpoints/${endpointId}/dto`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateDTO(dtoId: string, payload: UpdateDTOPayload): Promise<RequestDTO> {
  const res = await apiFetch<DTOResponse>(`/dtos/${dtoId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteDTO(dtoId: string): Promise<void> {
  await apiFetch<void>(`/dtos/${dtoId}`, { method: 'DELETE' })
}
