import { apiFetch } from '@/lib/api'
import type { Folder, CreateFolderPayload, UpdateFolderPayload } from '@/types/folder'

interface FolderResponse {
  data: Folder
}

interface FolderListResponse {
  data: Folder[]
}

export async function listFolders(projectId: string): Promise<Folder[]> {
  const res = await apiFetch<FolderListResponse>(`/projects/${projectId}/folders`)
  return res.data
}

export async function createFolder(
  projectId: string,
  payload: CreateFolderPayload,
): Promise<Folder> {
  const res = await apiFetch<FolderResponse>(`/projects/${projectId}/folders`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateFolder(id: string, payload: UpdateFolderPayload): Promise<Folder> {
  const res = await apiFetch<FolderResponse>(`/folders/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function duplicateFolder(id: string): Promise<Folder> {
  const res = await apiFetch<FolderResponse>(`/folders/${id}/duplicate`, { method: 'POST' })
  return res.data
}

export async function deleteFolder(id: string): Promise<void> {
  await apiFetch<void>(`/folders/${id}`, { method: 'DELETE' })
}
