import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import { apiFetch } from '@/lib/api'
import { isPrivateHost } from '@/lib/urlUtils'
import { describeUnresolvedUrl } from '@/lib/urlTokens'

export interface DispatchResult {
  request: ExecutionRequest
  response: ExecutionResponse
}

/**
 * fetch() deliberately hides *why* a request failed (security), so a genuine
 * connection-refused/unreachable-host case and an actual CORS rejection both
 * surface as the same opaque "Failed to fetch"/"Load failed" error — no browser
 * signal distinguishes them from JS. Two things are still detectable without
 * that signal, both from data already in hand: a protocol mismatch is visible
 * directly from the URL (an https:// target on a private/local host — local
 * dev backends are conventionally plain HTTP), and Electron can never hit a
 * CORS rejection at all (electron/main.js gives it its own CORS passthrough),
 * so a failure there is always connection-refused/unreachable, never CORS.
 */
function describeConnectionFailure(url: string, isElectronBuild: boolean): string {
  let parsed: URL | null
  try {
    parsed = new URL(url)
  } catch {
    parsed = null
  }

  if (parsed?.protocol === 'https:' && isPrivateHost(url)) {
    const httpUrl = `http:${url.slice(parsed.protocol.length)}`
    return `Could not connect over HTTPS to ${parsed.host} — local/private servers are usually plain HTTP. Try ${httpUrl} instead`
  }

  if (isElectronBuild) {
    return `Could not connect to ${parsed?.host ?? 'the server'} — it appears to be unreachable (connection refused, or not running)`
  }

  return 'Could not connect — the server may be unreachable or blocking cross-origin requests (CORS)'
}

/**
 * Dispatches a request and returns the captured request/response pair.
 * Network failures (CORS, DNS, connectivity, proxy rejection) are returned as
 * status 0 — never thrown — so callers always receive a DispatchResult
 * regardless of what went wrong.
 *
 * Electron has its own CORS passthrough (electron/main.js), so the desktop
 * build always fetches the target directly. The browser build fetches
 * localhost/private-network targets directly too — the backend proxy can't
 * reach the user's own network anyway, and its SSRF guard would reject them —
 * so only public targets route through the backend proxy (POST
 * /proxy/dispatch) to escape browser CORS.
 */
export async function dispatch(request: ExecutionRequest): Promise<DispatchResult> {
  return window.electronAPI || isPrivateHost(request.url)
    ? dispatchDirect(request)
    : dispatchViaProxy(request)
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
        statusText:
          describeUnresolvedUrl(request.url) ??
          (isCorsLikely
            ? describeConnectionFailure(request.url, Boolean(window.electronAPI))
            : message),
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
      response: {
        status: 0,
        statusText: describeUnresolvedUrl(request.url) ?? message,
        headers: {},
        body: '',
        durationMs,
      },
    }
  }
}
