import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import { apiFetch, ApiError } from '@/lib/api'
import { isPrivateHost } from '@/lib/urlUtils'
import { describeUnresolvedUrl } from '@/lib/urlTokens'

export interface DispatchResult {
  request: ExecutionRequest
  response: ExecutionResponse
}

/**
 * A browser address bar (and Postman) silently assumes `http://` when a typed URL
 * has no scheme at all (`localhost:84/api/login`, `example.com/api`). The WHATWG
 * URL parser doesn't treat that as an error to fall back on here — it happily
 * parses the leading `localhost:` as an opaque, non-special scheme instead of
 * throwing (`new URL('localhost:84/x').hostname === ''`), so the missing-scheme
 * case silently "succeeds" with an empty hostname rather than hitting the catch
 * below. That empty hostname then defeats isPrivateHost's localhost/private-IP
 * check in dispatch(), routing the request through the backend proxy, whose
 * `url:http,https` validation rejects it outright — "The url field must be a
 * valid URL" — with no hint the real problem is a missing scheme. Detected here
 * by requiring the `://` a real scheme always has, and left alone for anything
 * that already has one (including non-http schemes like `file://`, which the
 * backend's own scheme allowlist still rejects) or still contains an unresolved
 * `{{var}}` token.
 */
function ensureScheme(url: string): string {
  const trimmed = url.trim()
  if (trimmed.includes('{{') || /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)) {
    return url
  }
  return `http://${trimmed}`
}

/**
 * A browser address bar (and Postman) silently percent-encodes an otherwise-valid
 * URL before sending it — a raw space, a non-ASCII path segment, an IDN host. We
 * built the URL ourselves (base + path + interpolated query params), so it never
 * passes through that normalization unless we do it explicitly. Left unencoded, the
 * exact same URL then diverges by *which* path dispatches it: dispatchDirect's
 * fetch() encodes it for us and the request succeeds, while dispatchViaProxy's
 * backend validation (`url:http,https`) rejects it outright as invalid — a request
 * that would work fine against the real target instead fails before ever leaving
 * the browser, with no way to tell it apart from a real target-side error. Applied
 * once here (together with ensureScheme above) so both dispatch paths — and the
 * request/history record of what was actually sent — agree. Left untouched on
 * failure (e.g. a still-unresolved `{{var}}` or bare `{token}`) so the existing
 * unresolved-token messaging below still gets the original string to point at.
 */
function normalizeUrl(url: string): string {
  try {
    return new URL(ensureScheme(url)).href
  } catch {
    return url
  }
}

/**
 * Laravel's default validation-exception payload buries the actually-useful reason
 * (`errors.url: ["The url field must be a valid URL."]`) behind a generic top-level
 * message ("The given data was invalid."). Surfacing only `.message` for an
 * ApiError thrown by the /proxy/dispatch call silently drops that detail — the one
 * piece of information that would tell the user *why* their own platform declined
 * to even attempt the request, as opposed to the target failing.
 */
function describeProxyFailure(err: unknown): string {
  if (err instanceof ApiError) {
    const fieldMessages = Object.values(err.payload.errors ?? {}).flat()
    return fieldMessages.length > 0 ? fieldMessages.join(' ') : err.message
  }
  return err instanceof Error ? err.message : 'Network Error'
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

  return 'Could not connect — the server may be unreachable, or blocking cross-origin requests (CORS), a browser-only restriction Postboy\'s desktop app doesn\'t hit. Check the server\'s CORS config, or switch to the desktop app'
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
  // Message-enrichment below (describeUnresolvedUrl) matches literal `{{var}}`/`{token}`
  // syntax — normalizing would percent-encode those braces away before the check ever
  // runs, so the original string is threaded through separately just for that lookup.
  const normalized: ExecutionRequest = { ...request, url: normalizeUrl(request.url) }
  return window.electronAPI || isPrivateHost(normalized.url)
    ? dispatchDirect(normalized, request.url)
    : dispatchViaProxy(normalized, request.url)
}

async function dispatchDirect(request: ExecutionRequest, originalUrl: string): Promise<DispatchResult> {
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
          describeUnresolvedUrl(originalUrl) ??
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

async function dispatchViaProxy(request: ExecutionRequest, originalUrl: string): Promise<DispatchResult> {
  const start = performance.now()

  try {
    const response = await apiFetch<ExecutionResponse>('/proxy/dispatch', {
      method: 'POST',
      body: JSON.stringify(request),
    })

    return { request, response }
  } catch (err) {
    const durationMs = Math.round(performance.now() - start)
    const message = describeProxyFailure(err)

    return {
      request,
      response: {
        status: 0,
        statusText: describeUnresolvedUrl(originalUrl) ?? message,
        headers: {},
        body: '',
        durationMs,
      },
    }
  }
}
