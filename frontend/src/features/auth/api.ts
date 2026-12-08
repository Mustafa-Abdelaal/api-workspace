import { apiFetch } from '@/lib/api'
import type { AuthResponse, MeResponse, User } from '@/types/auth'

export interface RegisterPayload {
  name: string
  email: string
  password: string
  password_confirmation: string
}

export type LoginPayload =
  | { email: string; password: string; device_name: string }
  | { token: string; device_name: string }

export function register(payload: RegisterPayload): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function login(payload: LoginPayload): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export interface IamExchangePayload {
  code: string
  code_verifier: string
  redirect_uri: string
  device_name: string
}

export function iamExchange(payload: IamExchangePayload): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/auth/iam/exchange', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

/** A Login with iSupply session answers where to end the IAM session; any other answers nothing. */
export function logout(): Promise<{ iam_logout_url: string } | undefined> {
  return apiFetch<{ iam_logout_url: string } | undefined>('/auth/logout', { method: 'POST' })
}

export function me(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/auth/me')
}

export interface UpdateProfilePayload {
  name: string
  email: string
}

export interface ChangePasswordPayload {
  current_password: string
  password: string
  password_confirmation: string
}

export function updateProfile(payload: UpdateProfilePayload): Promise<{ user: User }> {
  return apiFetch<{ user: User }>('/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function changePassword(payload: ChangePasswordPayload): Promise<void> {
  return apiFetch<void>('/auth/password', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function regenerateToken(): Promise<{ token: string; access_token: string }> {
  return apiFetch<{ token: string; access_token: string }>('/auth/token/regenerate', {
    method: 'POST',
  })
}
