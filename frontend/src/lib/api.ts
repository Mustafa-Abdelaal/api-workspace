import { AUTH_STORAGE_KEY } from '@/lib/authStore'

export const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api'

export interface ApiErrorPayload {
  message: string
  errors?: Record<string, string[]>
  /** Set on the 401 that ends a Login with iSupply session; `message` then says why. */
  reason?: string
}

type SessionEndListener = (payload: ApiErrorPayload) => void

let sessionEndListener: SessionEndListener | null = null

/** The one place a rejected session is acted on, whichever screen made the call. */
export function onSessionEnd(listener: SessionEndListener): () => void {
  sessionEndListener = listener

  return () => {
    if (sessionEndListener === listener) sessionEndListener = null
  }
}

export class ApiError extends Error {
  readonly status: number
  readonly payload: ApiErrorPayload

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

function getToken(): string | null {
  // Read token directly from the persist key to avoid a circular import
  // between api.ts → authStore.ts. The persist key format is set in authStore.ts.
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { state?: { token?: unknown } }
    const token = parsed?.state?.token
    return typeof token === 'string' ? token : null
  } catch {
    return null
  }
}

// Auth uses Bearer tokens (Authorization header + localStorage), not cookies.
// credentials: 'include' is intentionally omitted — it is not needed here.
export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }

  // A FormData body (the proxy's file upload) gets its Content-Type, with the boundary, from fetch itself.
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`${BASE_URL}${path}`, { ...options, headers })

  if (!response.ok) {
    let errorPayload: ApiErrorPayload = { message: 'Request failed' }
    try {
      errorPayload = (await response.json()) as ApiErrorPayload
    } catch {
      // Non-JSON error body — keep default message
    }
    // A log out the user chose needs no "session expired"; an iSupply reason is still worth saying.
    const chosenSignOut = path === '/auth/logout' && !errorPayload.reason
    if (response.status === 401 && !chosenSignOut) {
      // A late answer for a token that has since been replaced must not end the new session. Once
      // signed out, a later answer may still be the one that carries the reason.
      const current = getToken()
      if (current === token || (current === null && errorPayload.reason)) sessionEndListener?.(errorPayload)
    }
    throw new ApiError(response.status, errorPayload)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
