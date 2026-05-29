import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'

export interface DispatchResult {
  request: ExecutionRequest
  response: ExecutionResponse
}

/**
 * Sends a browser fetch() and returns the captured request/response pair.
 * Timing is measured with performance.now(). Network failures (CORS, DNS,
 * connectivity) are returned as status 0 — never thrown — so callers always
 * receive a DispatchResult regardless of network conditions.
 */
export async function dispatch(request: ExecutionRequest): Promise<DispatchResult> {
  const start = performance.now()

  const init: RequestInit = { method: request.method, headers: request.headers }
  if (request.body !== null) {
    init.body = request.body
  }

  try {
    const res = await fetch(request.url, init)
    const body = await res.text()
    const durationMs = Math.round(performance.now() - start)

    const responseHeaders: Record<string, string> = {}
    res.headers.forEach((value, key) => {
      responseHeaders[key] = value
    })

    return {
      request,
      response: {
        status: res.status,
        statusText: res.statusText,
        headers: responseHeaders,
        body,
        durationMs,
      },
    }
  } catch (err) {
    const durationMs = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : 'Network Error'
    const isCorsLikely = message === 'Failed to fetch' || message === 'Load failed'

    return {
      request,
      response: {
        status: 0,
        statusText: isCorsLikely
          ? 'Could not connect — the server may be unreachable or blocking cross-origin requests (CORS)'
          : message,
        headers: {},
        body: '',
        durationMs,
      },
    }
  }
}
