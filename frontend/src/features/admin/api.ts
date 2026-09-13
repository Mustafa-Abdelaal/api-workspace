import { apiFetch } from '@/lib/api'
import type { AdminUser } from '@/types/auth'
import type { AdminProject, ProjectMember } from '@/types/project'

export interface CreateAdminUserPayload {
  name: string
  email: string
  password: string
  password_confirmation: string
  is_admin: boolean
  project_id?: string
  role?: string
}

export function listAdminUsers(): Promise<{ data: AdminUser[] }> {
  return apiFetch<{ data: AdminUser[] }>('/admin/users')
}

export function createAdminUser(payload: CreateAdminUserPayload): Promise<AdminUser> {
  return apiFetch<AdminUser>('/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function deleteAdminUser(userId: string): Promise<void> {
  return apiFetch<void>(`/admin/users/${userId}`, { method: 'DELETE' })
}

export function listAdminProjects(): Promise<{ data: AdminProject[] }> {
  return apiFetch<{ data: AdminProject[] }>('/admin/projects')
}

export function setAdminProjectVerified(projectId: string, isVerified: boolean): Promise<AdminProject> {
  return apiFetch<AdminProject>(`/admin/projects/${projectId}/verify`, {
    method: 'PATCH',
    body: JSON.stringify({ is_verified: isVerified }),
  })
}

export function listAdminProjectMembers(projectId: string): Promise<{ data: ProjectMember[] }> {
  return apiFetch<{ data: ProjectMember[] }>(`/admin/projects/${projectId}/members`)
}
