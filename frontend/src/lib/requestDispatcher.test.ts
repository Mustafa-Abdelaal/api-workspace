import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { delay, http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { dispatch, DISPATCH_CANCELLED_MESSAGE, DISPATCH_TIMEOUT_MS, PROXY_UNREACHABLE_MESSAGE, BROWSER_CONNECT_FAILED_MESSAGE } from './requestDispatcher'

const URL = 'https://api.example.com/dispatch-test'
// .env.test sets VITE_API_BASE_URL=http://localhost:8000/api — must match src/test/handlers.ts.
const PROXY_API = 'http://localhost:8000/api'
const GET_BODY_REFUSED_MESSAGE =
  'A GET with a body can’t be sent directly to this address from a browser. Use the desktop app, or remove the body.'

function mockElectron(): void {
  window.electronAPI = {
    versions: { node: '20', chrome: '120', electron: '30' },
    isDesktop: true,
    oauth2Authorize: vi.fn(),
  }
}

function clearElectron(): void {
  delete (window as { electronAPI?: unknown }).electronAPI
}

// ── Electron build: direct fetch() ──────────────────────────────────────────────

describe('dispatch — electron (direct fetch)', () => {
  beforeEach(() => {
    mockElectron()
  })

  afterEach(() => {
    clearElectron()
    vi.restoreAllMocks()
  })

  it('without its own sender, hands a GET with a body to a public host to the proxy', async () => {
    let sent: unknown = null
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: '{"q":"a"}' })

    expect(result.response.status).toBe(200)
    expect(sent).toEqual({ method: 'GET', url: URL, headers: {}, body: '{"q":"a"}' })
  })

  it('without its own sender, says why a GET with a body cannot go to a private host', async () => {
    const result = await dispatch({ method: 'GET', url: 'http://localhost:4000/search', headers: {}, body: '{"q":"a"}' })

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe(GET_BODY_REFUSED_MESSAGE)
  })

  it('skips the HTTP cache, which would send identical GETs one at a time', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ok: true })))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await Promise.all([1, 2].map(() => dispatch({ method: 'GET', url: URL, headers: {}, body: null })))

    expect(fetchSpy.mock.calls.map(([url, init]) => [url, init?.cache])).toEqual([
      [URL, 'no-store'],
      [URL, 'no-store'],
    ])
  })

  it.each([
    ['HEAD', 'no-store'],
    ['POST', 'default'],
    ['PUT', 'default'],
    ['PATCH', 'default'],
    ['DELETE', 'default'],
  ] as const)('sends %s with cache mode %s: no-store costs a CORS preflight per send, so only cached methods get it', async (method, mode) => {
    server.use(http.all(URL, () => new HttpResponse(null, { status: 204 })))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await dispatch({ method, url: URL, headers: {}, body: null })
    const cacheMode = fetchSpy.mock.calls[0][1]?.cache
    fetchSpy.mockRestore()

    expect(cacheMode).toBe(mode)
  })

  it("sends the user's own conditional and cache headers, and returns a 304 as it is", async () => {
    const own = { 'If-None-Match': '"v1"', 'If-Modified-Since': 'Wed, 01 Jan 2025 00:00:00 GMT', 'Cache-Control': 'max-age=60' }
    let sent: (string | null)[] = []
    server.use(
      http.get(URL, ({ request }) => {
        sent = Object.keys(own).map((name) => request.headers.get(name))
        return new HttpResponse(null, { status: 304 })
      }),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: own, body: null })

    expect(sent).toEqual(Object.values(own))
    expect(result.response.status).toBe(304)
  })

  it('returns status, body, and headers for a 200 response', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ok: true })))

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(200)
    expect(result.response.body).toContain('"ok":true')
    expect(result.response.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('keeps the bytes of a binary response (base64) and a short note as its body', async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00])
    server.use(http.get(URL, () => new HttpResponse(bytes, { headers: { 'content-type': 'image/png' } })))

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(Array.from(Uint8Array.from(atob(result.response.bodyBase64 ?? ''), (c) => c.charCodeAt(0)))).toEqual(Array.from(bytes))
    expect(result.response.body).toContain('Binary response, 10 bytes')
  })

  it('keeps a text response as text, with no bytes, whatever the content type', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ok: true })))
    const json = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
    expect(json.response.bodyBase64).toBeUndefined()

    server.use(http.get(URL, () => new HttpResponse('plain é', { headers: { 'content-type': 'application/vnd.custom' } })))
    const custom = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
    expect(custom.response.body).toBe('plain é')
    expect(custom.response.bodyBase64).toBeUndefined()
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

  it('returns a connection-refused-style message in Electron builds, never a CORS one (Electron bypasses CORS)', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).not.toContain('CORS')
      expect(result.response.statusText).toContain('unreachable')
    } finally {
      globalThis.fetch = original
    }
  })

  // ── Cause-specific network-error messages (P1-8) ────────────────────────────

  it('names the HTTPS/HTTP protocol mismatch when an https:// URL to a private/local host fails', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      const result = await dispatch({
        method: 'GET',
        url: 'https://localhost:8010/api',
        headers: {},
        body: null,
      })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toContain('HTTPS')
      expect(result.response.statusText).toContain('http://localhost:8010/api')
      expect(result.response.statusText).not.toContain('CORS')
    } finally {
      globalThis.fetch = original
    }
  })

  it("treats Firefox's NetworkError message as a connection failure, not a raw browser string", async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('NetworkError when attempting to fetch resource.'))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).not.toContain('NetworkError')
      expect(result.response.statusText).toMatch(/Could not connect/)
    } finally {
      globalThis.fetch = original
    }
  })

  it('leaves an unrecognised TypeError message as-is', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Request cannot be constructed from a URL that includes credentials'))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.statusText).toBe('Request cannot be constructed from a URL that includes credentials')
    } finally {
      globalThis.fetch = original
    }
  })

  it('sends nothing and names the missing host when the URL is only a path', async () => {
    const original = globalThis.fetch
    const fetchSpy = vi.fn().mockRejectedValue(new Error('Failed to fetch'))
    globalThis.fetch = fetchSpy
    let proxyCalled = false
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () => {
        proxyCalled = true
        return HttpResponse.json({ status: 0, statusText: 'Could not resolve host: health', headers: {}, body: '', durationMs: 1 })
      }),
    )

    try {
      const result = await dispatch({ method: 'GET', url: '/health', headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toContain('only a path (/health)')
      expect(result.response.statusText).not.toContain('CORS')
      expect(fetchSpy).not.toHaveBeenCalled()
      expect(proxyCalled).toBe(false)
    } finally {
      globalThis.fetch = original
    }
  })

  // ── Path-aware error messages (P0-3) ────────────────────────────────────────

  it('names the unresolved {{var}} token instead of guessing CORS when the URL still has one', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      const result = await dispatch({ method: 'GET', url: '{{missingVar}}/tasks', headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toContain('{{missingVar}}')
      expect(result.response.statusText).not.toContain('CORS')
    } finally {
      globalThis.fetch = original
    }
  })

  it('names the bare {token} path parameter when the URL still has one', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      const result = await dispatch({ method: 'GET', url: 'https://api.example.com/tasks/{id}', headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toContain('{id}')
      expect(result.response.statusText).toContain('{{id}}')
    } finally {
      globalThis.fetch = original
    }
  })

  // ── URL normalization (transparency sweep) ──────────────────────────────────

  it('percent-encodes an unsafe character in the URL before fetching, instead of sending it raw', async () => {
    let requestedUrl = ''
    server.use(
      http.get('https://api.example.com/*', ({ request }) => {
        requestedUrl = request.url
        return HttpResponse.json({ ok: true })
      }),
    )

    const result = await dispatch({
      method: 'GET',
      url: 'https://api.example.com/path with space',
      headers: {},
      body: null,
    })

    expect(requestedUrl).toBe('https://api.example.com/path%20with%20space')
    expect(result.request.url).toBe('https://api.example.com/path%20with%20space')
    expect(result.response.status).toBe(200)
  })

  // ── Response-time breakdown from the browser's Resource Timing entry ──────────

  // `startTime` far ahead of the real clock stands for "recorded after this send started". The clock itself
  // is left alone: files share one environment per worker, and a frozen `performance.now` reaches all of it.
  const entry = (over: Partial<PerformanceResourceTiming> = {}) =>
    ({
      startTime: 1e12,
      redirectStart: 0,
      redirectEnd: 0,
      domainLookupStart: 10,
      domainLookupEnd: 14,
      connectStart: 14,
      secureConnectionStart: 30,
      connectEnd: 60,
      requestStart: 61,
      responseStart: 161,
      // A download far longer than any test send, so the phases cover the response time unless a test says otherwise.
      responseEnd: 60_161,
      ...over,
    }) as PerformanceResourceTiming

  async function sendWithEntries(entries: PerformanceResourceTiming[], delayMs = 0) {
    server.use(
      http.get(URL, async () => {
        await delay(delayMs)
        return HttpResponse.json({ ok: true })
      }),
    )
    const lookup = vi.spyOn(performance, 'getEntriesByName').mockReturnValue(entries)
    const { response } = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
    expect(response.status).toBe(200)
    expect(lookup).toHaveBeenCalledWith(URL, 'resource')
    return response
  }

  it.each([
    ['HTTPS', 30, { redirects: 0, dns: 4, connect: 16, tls: 30, wait: 100, download: 60_000, direct: true }],
    ['plain HTTP, with no TLS phase', 0, { redirects: 0, dns: 4, connect: 46, tls: null, wait: 100, download: 60_000, direct: true }],
  ])('breaks a direct send down by phase (%s)', async (_name, secureConnectionStart, expected) => {
    const response = await sendWithEntries([entry({ secureConnectionStart })])
    expect(response.timings).toEqual(expected)
  })

  it('reports the time of the earlier hops of a followed redirect', async () => {
    const response = await sendWithEntries([entry({ redirectStart: 5, redirectEnd: 125 })])
    expect(response.timings?.redirects).toBe(120)
  })

  it('reads its own entry, not an earlier or a later send of the same URL', async () => {
    const response = await sendWithEntries([
      entry({ startTime: -1, responseEnd: 500 }),
      entry(),
      entry({ startTime: 2e12, responseEnd: 900 }),
    ])
    expect(response.timings?.download).toBe(60_000)
  })

  it('reports what the phases leave of the response time, such as a CORS preflight, as other', async () => {
    // A reused connection after a preflight: 7 ms of phases inside a send that took far longer.
    const reused = entry({
      domainLookupStart: 10,
      domainLookupEnd: 10,
      connectStart: 10,
      secureConnectionStart: 0,
      connectEnd: 10,
      requestStart: 10,
      responseStart: 15,
      responseEnd: 17,
    })
    const response = await sendWithEntries([reused], 50)
    expect(response.durationMs).toBeGreaterThan(30)
    expect(response.timings?.other).toBe(response.durationMs - 7)
  })

  it('looks once more, a task later, for an entry the browser has not recorded yet', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ok: true })))
    const lookup = vi.spyOn(performance, 'getEntriesByName').mockReturnValueOnce([]).mockReturnValue([entry()])
    const { response } = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
    expect(response.timings?.wait).toBe(100)
    expect(lookup).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['hides the phases', [entry({ requestStart: 0, responseStart: 0 })]],
    ['recorded no entry', []],
  ])('keeps the plain time when the browser %s', async (_name, entries) => {
    const response = await sendWithEntries(entries)
    expect(response).not.toHaveProperty('timings')
  })

  it('makes room in the timing buffer before sending, so a long session still gets a breakdown', async () => {
    const clear = vi.spyOn(performance, 'clearResourceTimings')
    let clearedBeforeRequest = false
    server.use(
      http.get(URL, () => {
        clearedBeforeRequest = clear.mock.calls.length === 1
        return HttpResponse.json({ ok: true })
      }),
    )
    await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
    expect(clearedBeforeRequest).toBe(true)
    expect(clear).toHaveBeenCalledTimes(1)
  })
})

// ── Browser build: backend proxy ────────────────────────────────────────────────

describe('dispatch — browser (backend proxy)', () => {
  beforeEach(() => {
    clearElectron()
  })

  it('POSTs the request spec to /proxy/dispatch and returns the mapped response', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async ({ request }) => {
        const body = await request.json()
        expect(body).toEqual({ method: 'GET', url: URL, headers: {}, body: null })

        return HttpResponse.json({
          status: 200,
          statusText: 'OK',
          headers: { 'x-a': '1' },
          body: '{"ok":true}',
          durationMs: 42,
        })
      }),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(200)
    expect(result.response.body).toBe('{"ok":true}')
    expect(result.response.headers['x-a']).toBe('1')
    expect(result.response.durationMs).toBe(42)
  })

  it('names the headers that carry the auth, so the proxy keeps them from another site', async () => {
    let sent: unknown = null
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )
    const spec = { method: 'GET', url: URL, headers: { 'X-Access-Code': 'k' }, body: null }

    const result = await dispatch(spec, { credentialHeaders: ['X-Access-Code', ''] })

    expect(sent).toEqual({ ...spec, credential_headers: ['X-Access-Code'] })
    // Not part of the request itself, which is what History keeps.
    expect(result.request).toEqual(spec)
  })

  it('hands a GET with a body to the proxy, which sends it', async () => {
    let sent: unknown = null
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: '{"q":"a"}' })

    expect(result.response.status).toBe(200)
    expect(sent).toEqual({ method: 'GET', url: URL, headers: {}, body: '{"q":"a"}' })
  })

  it('stops a request going through the proxy: status 0 and "Request cancelled"', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )
    const controller = new AbortController()

    const pending = dispatch({ method: 'GET', url: URL, headers: {}, body: null }, { signal: controller.signal })
    setTimeout(() => controller.abort(), 20)
    const result = await pending

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe(DISPATCH_CANCELLED_MESSAGE)
  })

  it('never calls fetch() directly against the target URL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 }),
      ),
    )

    await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(fetchSpy).not.toHaveBeenCalledWith(URL, expect.anything())
    fetchSpy.mockRestore()
  })

  it('passes through a non-2xx target status embedded in the proxy response without throwing', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ status: 404, statusText: 'Not Found', headers: {}, body: '', durationMs: 5 }),
      ),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(404)
  })

  it.each([
    ['Chromium', 'Failed to fetch'],
    ['Safari', 'Load failed'],
    ['Firefox', 'NetworkError when attempting to fetch resource.'],
  ])('names the Postboy server, not a raw browser string, when %s cannot reach it', async (_browser, raw) => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError(raw))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toBe(PROXY_UNREACHABLE_MESSAGE)
    } finally {
      globalThis.fetch = original
    }
  })

  it('leaves an unrecognised proxy-call error message as-is', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Request cannot be constructed from a URL that includes credentials'))

    try {
      const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })
      expect(result.response.statusText).toBe('Request cannot be constructed from a URL that includes credentials')
    } finally {
      globalThis.fetch = original
    }
  })

  it('returns status 0 when the proxy endpoint itself rejects the request (e.g. SSRF guard)', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ message: 'Refusing to proxy request: private IP.' }, { status: 403 }),
      ),
    )

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toContain('Refusing to proxy')
  })

  it('echoes back the request in the result', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 }),
      ),
    )

    const req = { method: 'GET', url: URL, headers: { 'x-tag': 'val' }, body: null }
    const result = await dispatch(req)

    expect(result.request).toEqual(req)
  })

  // ── Path-aware error messages (P0-3) ────────────────────────────────────────

  it('rewrites the backend\'s raw "must be a valid URL" message when the URL has an unresolved {{var}}', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ message: 'The url field must be a valid URL.' }, { status: 422 }),
      ),
    )

    const result = await dispatch({ method: 'GET', url: '{{missingVar}}/tasks', headers: {}, body: null })

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toContain('{{missingVar}}')
    expect(result.response.statusText).not.toContain('must be a valid URL')
  })

  it('rewrites the backend\'s raw message when the URL has a bare {token} path parameter', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ message: 'The url field must be a valid URL.' }, { status: 422 }),
      ),
    )

    const result = await dispatch({ method: 'GET', url: 'https://api.example.com/tasks/{id}', headers: {}, body: null })

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toContain('{id}')
    expect(result.response.statusText).not.toContain('must be a valid URL')
  })

  // ── URL normalization (transparency sweep) ──────────────────────────────────

  it('sends a percent-encoded URL to the proxy instead of the raw one Laravel\'s url:http,https rule would reject', async () => {
    let sentUrl = ''
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async ({ request }) => {
        const body = (await request.json()) as { url: string }
        sentUrl = body.url
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )

    const result = await dispatch({
      method: 'GET',
      url: 'https://api.example.com/path with space',
      headers: {},
      body: null,
    })

    expect(sentUrl).toBe('https://api.example.com/path%20with%20space')
    expect(result.response.status).toBe(200)
  })

  it('defaults a scheme-less public host to http:// so Laravel\'s url:http,https rule accepts it', async () => {
    let sentUrl = ''
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, async ({ request }) => {
        const body = (await request.json()) as { url: string }
        sentUrl = body.url
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )

    const result = await dispatch({
      method: 'GET',
      url: 'api.example.com/dispatch-test',
      headers: {},
      body: null,
    })

    expect(sentUrl).toBe('http://api.example.com/dispatch-test')
    expect(result.response.status).toBe(200)
  })

  it('surfaces the backend\'s field-specific validation reason instead of the generic top-level message', async () => {
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json(
          {
            message: 'The given data was invalid.',
            errors: { method: ['The selected method is invalid.'] },
          },
          { status: 422 },
        ),
      ),
    )

    const result = await dispatch({ method: 'TRACE', url: URL, headers: {}, body: null })

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe('The selected method is invalid.')
  })
})

// ── Browser build: private-network targets bypass the proxy ────────────────────

describe('dispatch — browser, localhost/private-network target (direct fetch)', () => {
  beforeEach(() => {
    clearElectron()
  })

  it('fetches a localhost target directly instead of going through the proxy', async () => {
    const LOCAL_URL = 'http://localhost:4000/health'
    server.use(http.get(LOCAL_URL, () => HttpResponse.json({ ok: true })))
    const proxySpy = vi.fn()
    server.use(http.post(`${PROXY_API}/proxy/dispatch`, proxySpy))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const result = await dispatch({ method: 'GET', url: LOCAL_URL, headers: {}, body: null })
    const cacheMode = fetchSpy.mock.calls[0][1]?.cache
    fetchSpy.mockRestore()

    expect(cacheMode).toBe('no-store')
    expect(result.response.status).toBe(200)
    expect(proxySpy).not.toHaveBeenCalled()
  })

  it('defaults a scheme-less localhost URL to http:// and fetches it directly instead of going through the proxy', async () => {
    server.use(http.get('http://localhost:4000/api/login', () => HttpResponse.json({ ok: true })))
    const proxySpy = vi.fn()
    server.use(http.post(`${PROXY_API}/proxy/dispatch`, proxySpy))

    const result = await dispatch({ method: 'GET', url: 'localhost:4000/api/login', headers: {}, body: null })

    expect(result.response.status).toBe(200)
    expect(result.request.url).toBe('http://localhost:4000/api/login')
    expect(proxySpy).not.toHaveBeenCalled()
  })

  it('fetches a LAN IP target directly instead of going through the proxy', async () => {
    const LAN_URL = 'http://192.168.1.50:3000/api'
    server.use(http.get(LAN_URL, () => HttpResponse.json({ ok: true })))
    const proxySpy = vi.fn()
    server.use(http.post(`${PROXY_API}/proxy/dispatch`, proxySpy))

    const result = await dispatch({ method: 'GET', url: LAN_URL, headers: {}, body: null })

    expect(result.response.status).toBe(200)
    expect(proxySpy).not.toHaveBeenCalled()
  })

  it('sends a DELETE body straight to a localhost target', async () => {
    const LOCAL_URL = 'http://localhost:4000/items'
    let captured: unknown = null
    server.use(
      http.delete(LOCAL_URL, async ({ request }) => {
        captured = await request.json()
        return HttpResponse.json({ ok: true })
      }),
    )

    const result = await dispatch({ method: 'DELETE', url: LOCAL_URL, headers: { 'Content-Type': 'application/json' }, body: '{"ids":[1,2]}' })

    expect(result.response.status).toBe(200)
    expect(captured).toEqual({ ids: [1, 2] })
  })

  it('says why a GET with a body cannot go straight to a localhost target, without sending it', async () => {
    const LOCAL_URL = 'http://localhost:4000/search'
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const result = await dispatch({ method: 'GET', url: LOCAL_URL, headers: {}, body: '{"q":"a"}' })

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe(GET_BODY_REFUSED_MESSAGE)
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('still routes a public target through the proxy', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    server.use(
      http.post(`${PROXY_API}/proxy/dispatch`, () =>
        HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 }),
      ),
    )

    await dispatch({ method: 'GET', url: URL, headers: {}, body: null })

    expect(fetchSpy).not.toHaveBeenCalledWith(URL, expect.anything())
    fetchSpy.mockRestore()
  })

  // ── Cause-specific network-error messages (P1-8) ────────────────────────────

  it('keeps the CORS-flavored message for a plain-HTTP private-network target failing in the browser build', async () => {
    const original = globalThis.fetch
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'))

    try {
      const result = await dispatch({
        method: 'GET',
        url: 'http://192.168.1.50:3000/api',
        headers: {},
        body: null,
      })
      expect(result.response.status).toBe(0)
      expect(result.response.statusText).toContain('CORS')
      expect(result.response.statusText).toBe(BROWSER_CONNECT_FAILED_MESSAGE)
      expect(result.response.statusText).not.toContain('Check the server')
    } finally {
      globalThis.fetch = original
    }
  })
})


// ── Stop and timeout ─────────────────────────────────────────────────────────────

describe('dispatch — stop and timeout', () => {
  beforeEach(() => {
    mockElectron()
  })

  afterEach(() => {
    clearElectron()
    vi.useRealTimers()
  })

  it('resolves with status 0 and "Request cancelled" when the signal is aborted mid-flight', async () => {
    server.use(
      http.get(URL, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ ok: true })
      }),
    )
    const controller = new AbortController()

    const pending = dispatch({ method: 'GET', url: URL, headers: {}, body: null }, { signal: controller.signal })
    setTimeout(() => controller.abort(), 20)
    const result = await pending

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe(DISPATCH_CANCELLED_MESSAGE)
  })

  it('does not send anything when the signal is already aborted', async () => {
    let hit = false
    server.use(http.get(URL, () => { hit = true; return HttpResponse.json({}) }))
    const controller = new AbortController()
    controller.abort()

    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null }, { signal: controller.signal })

    expect(result.response.statusText).toBe(DISPATCH_CANCELLED_MESSAGE)
    expect(hit).toBe(false)
  })

  it('gives up after the timeout and says how long it waited', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )

    const pending = dispatch({ method: 'GET', url: URL, headers: {}, body: null })
    await vi.advanceTimersByTimeAsync(DISPATCH_TIMEOUT_MS)
    const result = await pending

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe('Timed out after 120s — the server did not answer')
    vi.restoreAllMocks()
  })

  it('gives up a direct send after the request’s own wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )

    const pending = dispatch({ method: 'GET', url: URL, headers: {}, body: null }, { waitSeconds: 5 })
    await vi.advanceTimersByTimeAsync(5000)
    const result = await pending

    expect(result.response.statusText).toBe('Timed out after 5s — the server did not answer')
    vi.restoreAllMocks()
  })

  it('tells the proxy how long to wait, only when the request sets it', async () => {
    const stub = window.electronAPI
    delete window.electronAPI
    const sent: Array<Record<string, unknown>> = []
    server.use(
      http.post('*/proxy/dispatch', async ({ request }) => {
        sent.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 1 })
      }),
    )
    const publicGet = { method: 'GET' as const, url: 'https://api.example.com/report', headers: {}, body: null }

    await dispatch(publicGet, { waitSeconds: 200 })
    await dispatch(publicGet, { waitSeconds: null })

    expect(sent[0].timeout_seconds).toBe(200)
    expect(sent[1]).not.toHaveProperty('timeout_seconds')
    window.electronAPI = stub
  })

  it('a normal response is untouched by the guard', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ok: true })))
    const result = await dispatch({ method: 'GET', url: URL, headers: {}, body: null }, { signal: new AbortController().signal })
    expect(result.response.status).toBe(200)
  })
})
