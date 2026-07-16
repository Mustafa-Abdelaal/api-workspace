import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import { apiFetch } from '@/lib/api'

export interface DispatchResult {
  request: ExecutionRequest
  response: ExecutionResponse
}

/**
 * Dispatches a request and returns the captured request/response pair.
 * Network failures (CORS, DNS, connectivity, proxy rejection) are returned as
 * status 0 — never thrown — so callers always receive a DispatchResult
 * regardless of what went wrong.
 *
 * Electron has its own CORS passthrough (electron/main.js), so the desktop
 * build fetches the target directly. The browser build has no such escape
 * hatch, so it routes through the backend proxy (POST /proxy/dispatch),
 * which isn't subject to browser CORS.
 */
export async function dispatch(request: ExecutionRequest): Promise<DispatchResult> {
  return window.electronAPI ? dispatchDirect(request) : dispatchViaProxy(request)
}

async function dispatchDirect(request: ExecutionRequest): Promise<DispatchResult> {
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

async function dispatchViaProxy(request: ExecutionRequest): Promise<DispatchResult> {
  const start = performance.now()

  try {
    const response = await apiFetch<ExecutionResponse>('/proxy/dispatch', {
      method: 'POST',
      body: JSON.stringify(request),
    })

    return { request, response }
  } catch (err) {
    const durationMs = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : 'Network Error'

    return {
      request,
      response: { status: 0, statusText: message, headers: {}, body: '', durationMs },
    }
  }
}
