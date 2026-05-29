import { describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { dispatch } from './requestDispatcher'

const URL = 'https://api.example.com/dispatch-test'

// ── Happy path ────────────────────────────────────────────────────────────────

describe('dispatch', () => {
  it('returns status, body, and headers for a 200 response', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ok: true })))

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(200)
    expect(result.response.body).toContain('"ok":true')
    expect(result.response.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('passes through non-2xx status codes without throwing', async () => {
    server.use(
      http.get(URL, () => HttpResponse.json({ message: 'not found' }, { status: 404 })),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(404)
  })

  it('captures response headers in the result', async () => {
    server.use(
      http.get(URL, () =>
        new HttpResponse(null, { headers: { 'x-custom': 'yes', 'content-type': 'text/plain' } }),
      ),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.headers['x-custom']).toBe('yes')
  })

  it('sends the request body for POST requests', async () => {
    let capturedBody: unknown = null
    server.use(
      http.post(URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ created: true }, { status: 201 })
      }),
    )

    const result = await dispatch({
      method: 'POST',
      url: URL,
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"test"}',
    })

    expect(result.response.status).toBe(201)
    expect(capturedBody).toEqual({ name: 'test' })
  })

  it('does not attach a body when body is null', async () => {
    let hasBody = false
    server.use(
      http.get(URL, async ({ request }) => {
        hasBody = request.body !== null
        return HttpResponse.json({})
      }),
    )

    await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(hasBody).toBe(false)
  })

  it('echoes back the request in the result', async () => {
    server.use(http.get(URL, () => HttpResponse.json({})))

    const req = { method: 'GET', url: URL, headers: { 'x-tag': 'val' }, body: null }
    const result = await dispatch(req)

    expect(result.request).toEqual(req)
  })

  // ── Network / CORS errors ──────────────────────────────────────────────────

  it('returns status 0 and the error message when fetch rejects', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Custom network error'))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toBe('Custom network error')
      expect(result.response.durationMs).toBeGreaterThanOrEqual(0)
    } finally {
      globalThis.fetch = original
    }
  })

  it('returns a CORS hint message when fetch rejects with "Failed to fetch"', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toContain('CORS')
    } finally {
      globalThis.fetch = original
    }
  })
})
