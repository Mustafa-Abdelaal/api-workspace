import { apiFetch } from '@/lib/api'
import type { Project } from '@/types/project'

interface ProjectListResponse {
  data: Project[]
}

interface ProjectResponse {
  data: Project
}

export interface CreateProjectPayload {
  name: string
  description?: string | null
}

export interface UpdateProjectPayload {
  name?: string
  description?: string | null
}

export async function listProjects(): Promise<Project[]> {
  const res = await apiFetch<ProjectListResponse>('/projects')
  return res.data
}

export async function createProject(payload: CreateProjectPayload): Promise<Project> {
  const res = await apiFetch<ProjectResponse>('/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateProject(id: string, payload: UpdateProjectPayload): Promise<Project> {
  const res = await apiFetch<ProjectResponse>(`/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteProject(id: string): Promise<void> {
  await apiFetch<void>(`/projects/${id}`, { method: 'DELETE' })
}
