import { apiFetch } from '@/lib/api'
import type { User } from '@/types/auth'

export interface CreateAdminUserPayload {
  name: string
  email: string
  password: string
  password_confirmation: string
  is_admin: boolean
}

export function listAdminUsers(): Promise<{ data: User[] }> {
  return apiFetch<{ data: User[] }>('/admin/users')
}

export function createAdminUser(payload: CreateAdminUserPayload): Promise<User> {
  return apiFetch<User>('/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function deleteAdminUser(userId: string): Promise<void> {
  return apiFetch<void>(`/admin/users/${userId}`, { method: 'DELETE' })
}
