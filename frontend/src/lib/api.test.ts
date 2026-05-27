import { beforeEach, describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { ApiError, apiFetch } from './api'
import { AUTH_STORAGE_KEY } from './authStore'

// apiFetch defaults to this base when VITE_API_URL is not set in the test env.
const API = 'http://localhost:8000/api'

describe('apiFetch', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  // ── Authorization header ────────────────────────────────────────────────────

  describe('Authorization header', () => {
    it('omits the Authorization header when no token is stored', async () => {
      let capturedAuth: string | null = 'not-checked'
      server.use(
        http.get(`${API}/test-no-token`, ({ request }) => {
          capturedAuth = request.headers.get('Authorization')
          return HttpResponse.json({ ok: true })
        }),
      )
      await apiFetch('/test-no-token')
      expect(capturedAuth).toBeNull()
    })

    it('injects Bearer token when the persist key contains a valid token', async () => {
      localStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ state: { token: 'my-sanctum-token', user: null } }),
      )
      let capturedAuth: string | null = null
      server.use(
        http.get(`${API}/test-with-token`, ({ request }) => {
          capturedAuth = request.headers.get('Authorization')
          return HttpResponse.json({ ok: true })
        }),
      )
      await apiFetch('/test-with-token')
      expect(capturedAuth).toBe('Bearer my-sanctum-token')
    })

    it('handles malformed localStorage JSON without throwing', async () => {
      localStorage.setItem(AUTH_STORAGE_KEY, 'not{{valid}}json')
      server.use(
        http.get(`${API}/test-corrupt-storage`, () => HttpResponse.json({ ok: true })),
      )
      // Should not throw — the corrupt value silently falls back to no token
      await expect(apiFetch('/test-corrupt-storage')).resolves.toBeDefined()
    })

    it('ignores a non-string token value in the persist state', async () => {
      // Guard against a future bug where something writes a number/boolean as the token
      localStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ state: { token: 42, user: null } }),
      )
      let capturedAuth: string | null = 'not-checked'
      server.use(
        http.get(`${API}/test-bad-token-type`, ({ request }) => {
          capturedAuth = request.headers.get('Authorization')
          return HttpResponse.json({ ok: true })
        }),
      )
      await apiFetch('/test-bad-token-type')
      expect(capturedAuth).toBeNull()
    })
  })

  // ── Content-Type header ────────────────────────────────────────────────────

  describe('Content-Type header', () => {
    it('sets Content-Type: application/json when a body is provided', async () => {
      let capturedContentType: string | null = null
      server.use(
        http.post(`${API}/test-ct-body`, ({ request }) => {
          capturedContentType = request.headers.get('Content-Type')
          return HttpResponse.json({ ok: true })
        }),
      )
      await apiFetch('/test-ct-body', { method: 'POST', body: JSON.stringify({ foo: 'bar' }) })
      expect(capturedContentType).toContain('application/json')
    })

    it('does NOT set Content-Type for requests without a body', async () => {
      let capturedContentType: string | null = 'not-checked'
      server.use(
        http.get(`${API}/test-ct-nobody`, ({ request }) => {
          capturedContentType = request.headers.get('Content-Type')
          return HttpResponse.json({ ok: true })
        }),
      )
      await apiFetch('/test-ct-nobody')
      expect(capturedContentType).toBeNull()
    })
  })

  // ── Error handling ────────────────────────────────────────────────────────

  describe('error handling', () => {
    it('throws ApiError carrying status 422 and structured field errors', async () => {
      server.use(
        http.post(`${API}/test-422`, () =>
          HttpResponse.json(
            { message: 'Validation failed', errors: { name: ['Name is required.'] } },
            { status: 422 },
          ),
        ),
      )
      const err = await apiFetch('/test-422', { method: 'POST', body: '{}' }).catch((e) => e)
      expect(err).toBeInstanceOf(ApiError)
      const apiErr422 = err as ApiError
      expect(apiErr422.status).toBe(422)
      expect(apiErr422.payload.message).toBe('Validation failed')
      expect(apiErr422.payload.errors?.name[0]).toBe('Name is required.')
    })

    it('throws ApiError with status 401 for unauthenticated responses', async () => {
      server.use(
        http.get(`${API}/test-401`, () =>
          HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 }),
        ),
      )
      const err = await apiFetch('/test-401').catch((e) => e)
      expect(err).toBeInstanceOf(ApiError)
      const apiErr401 = err as ApiError
      expect(apiErr401.status).toBe(401)
      expect(apiErr401.message).toBe('Unauthenticated.')
    })

    it('uses the fallback "Request failed" message when the error body is not JSON', async () => {
      server.use(
        http.get(`${API}/test-non-json-error`, () =>
          new HttpResponse('Internal Server Error', { status: 500 }),
        ),
      )
      const err = await apiFetch('/test-non-json-error').catch((e) => e)
      expect(err).toBeInstanceOf(ApiError)
      const apiErr500 = err as ApiError
      expect(apiErr500.status).toBe(500)
      expect(apiErr500.payload.message).toBe('Request failed')
    })
  })

  // ── Response handling ─────────────────────────────────────────────────────

  describe('response handling', () => {
    it('returns the parsed JSON body for a successful 200 response', async () => {
      server.use(
        http.get(`${API}/test-200`, () => HttpResponse.json({ greeting: 'hello' })),
      )
      const data = await apiFetch<{ greeting: string }>('/test-200')
      expect(data.greeting).toBe('hello')
    })

    it('returns undefined for a 204 No Content response', async () => {
      server.use(
        http.delete(`${API}/test-204`, () => new HttpResponse(null, { status: 204 })),
      )
      const result = await apiFetch('/test-204', { method: 'DELETE' })
      expect(result).toBeUndefined()
    })

    it('always sends Accept: application/json', async () => {
      let capturedAccept: string | null = null
      server.use(
        http.get(`${API}/test-accept`, ({ request }) => {
          capturedAccept = request.headers.get('Accept')
          return HttpResponse.json({ ok: true })
        }),
      )
      await apiFetch('/test-accept')
      expect(capturedAccept).toBe('application/json')
    })
  })
})
