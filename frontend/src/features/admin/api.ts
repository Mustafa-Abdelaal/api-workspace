import { apiFetch } from '@/lib/api'
import type { AdminUser } from '@/types/auth'

export interface CreateAdminUserPayload {
  name: string
  email: string
  password: string
  password_confirmation: string
  is_admin: boolean
  project_id?: string
  role?: string
}

export interface AdminProjectOption {
  id: string
  name: string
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

export function listAdminProjects(): Promise<{ data: AdminProjectOption[] }> {
  return apiFetch<{ data: AdminProjectOption[] }>('/admin/projects')
}
