import { http, HttpResponse } from 'msw'
import type { User } from '@/types/auth'

export const mockUser: User = {
  id: '01JRTEST000000USER00000001',
  name: 'Test User',
  email: 'test@example.com',
  created_at: '2026-01-01T00:00:00.000000Z',
}

export const mockToken = 'sanctum|test-token-abc123'

// All handlers use the fallback base URL that api.ts defaults to when
// VITE_API_URL is not set in the test environment.
const API = 'http://localhost:8000/api'

export const handlers = [
  http.post(`${API}/auth/register`, () => {
    return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { email?: string; password?: string }
    if (body.password === 'wrongpassword') {
      return HttpResponse.json(
        {
          message: 'The provided credentials are incorrect.',
          errors: { email: ['The provided credentials are incorrect.'] },
        },
        { status: 422 },
      )
    }
    return HttpResponse.json({ user: mockUser, token: mockToken })
  }),

  http.post(`${API}/auth/logout`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${API}/auth/me`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ user: mockUser })
  }),
]
