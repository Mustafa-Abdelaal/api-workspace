import type { ExecutionRequest, ExecutionResponse, ResponseTimings } from '@/types/execution'
import { apiFetch, ApiError } from '@/lib/api'
import { decodeDirectBody } from '@/lib/binaryBody'
import { desktopGet, DesktopSendError, type DesktopResponse } from '@/lib/desktopGet'
import { isPrivateHost } from '@/lib/urlUtils'
import { describeMissingHost, describeUnresolvedUrl } from '@/lib/urlTokens'
import { getPickedFile, MAX_UPLOAD_FILE_BYTES, MAX_UPLOAD_TOTAL_BYTES } from '@/lib/multipartFiles'
import { missingFileMessage, requestFiles } from '@/lib/multipartBody'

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
  const message = err instanceof Error ? err.message : 'Network Error'
  // The opaque failure here is the browser failing to reach Postboy's own server (the proxy),
  // not the target — so it is neither the target's CORS nor its host being down.
  return OPAQUE_FETCH_FAILURES.includes(message) ? PROXY_UNREACHABLE_MESSAGE : message
}

/** Status text when the browser cannot reach Postboy's server to have it send the request. */
export const PROXY_UNREACHABLE_MESSAGE =
  'Could not reach the Postboy server, which sends requests to public hosts for you — check your connection and try again'

/** Status text when a browser-build request cannot connect (unreachable host or browser CORS block). */
export const BROWSER_CONNECT_FAILED_MESSAGE =
  'Could not connect — server unreachable, or blocked by the browser (CORS)'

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

  return BROWSER_CONNECT_FAILED_MESSAGE
}

/** What `fetch()` rejects with when it cannot say why: Chromium, Safari and Firefox each word it
 * their own way (the same opaque failure — see `describeConnectionFailure`). */
const OPAQUE_FETCH_FAILURES = [
  'Failed to fetch',
  'Load failed',
  'NetworkError when attempting to fetch resource.',
]

/** How long one request may take before it is given up on, unless it sets its own wait. Generous on
 * purpose: race and lock-contention runs are slow by nature, but a request that never answers must
 * not leave Send disabled until the tab is reloaded. */
export const DISPATCH_TIMEOUT_MS = 120_000

/** Through the proxy the server enforces the request's wait; this much longer, the client only
 * guards against the server itself not answering (an upload also spends part of it). */
const PROXY_GRACE_MS = 30_000

/** The status text a request the user stopped comes back with (status 0, like any failure). */
export const DISPATCH_CANCELLED_MESSAGE = 'Request cancelled'

/** True for the two status-0 reasons that are not a connection failure. */
export function isStoppedOrTimedOut(statusText: string | null | undefined): statusText is string {
  return statusText === DISPATCH_CANCELLED_MESSAGE || (statusText?.startsWith('Timed out after ') ?? false)
}

export interface DispatchOptions {
  /** Abort to cancel the request: it resolves with `status: 0` and `DISPATCH_CANCELLED_MESSAGE`. */
  signal?: AbortSignal
  /** Names of the headers the request's auth writes (`authInjectionKeys`): an API key can sit under any
   * name, so the proxy is told which ones to keep from another site on a redirect. */
  credentialHeaders?: string[]
  /** The request's own "Wait up to N seconds"; unset keeps each path's default. */
  waitSeconds?: number | null
}

interface AbortGuard {
  signal: AbortSignal
  /** The reason the request ended early, when it did, else null. */
  describe: () => string | null
  dispose: () => void
}

/** Joins the caller's cancel signal with the timeout into one signal for `fetch`. Written
 * out rather than `AbortSignal.any`/`timeout` so every supported runtime behaves the same. */
function createAbortGuard(timeoutMs: number, external?: AbortSignal): AbortGuard {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const onExternalAbort = () => controller.abort()
  if (external?.aborted) controller.abort()
  else external?.addEventListener('abort', onExternalAbort, { once: true })
  return {
    signal: controller.signal,
    describe: () => {
      if (timedOut) return `Timed out after ${timeoutMs / 1000}s — the server did not answer`
      if (external?.aborted) return DISPATCH_CANCELLED_MESSAGE
      return null
    },
    dispose: () => {
      clearTimeout(timer)
      external?.removeEventListener('abort', onExternalAbort)
    },
  }
}

/**
 * Dispatches a request and returns the captured request/response pair.
 * Network failures (CORS, DNS, connectivity, proxy rejection) are returned as
 * status 0 — never thrown — so callers always receive a DispatchResult
 * regardless of what went wrong.
 *
 * Electron has its own CORS passthrough (electron/main.js), so the desktop
 * build sends to the target directly (through fetch; a GET with a body goes
 * through the main process, since fetch refuses one). The browser build fetches
 * localhost/private-network targets directly too — the backend proxy can't
 * reach the user's own network anyway, and its SSRF guard would reject them —
 * so only public targets route through the backend proxy (POST
 * /proxy/dispatch) to escape browser CORS.
 */
export async function dispatch(request: ExecutionRequest, options: DispatchOptions = {}): Promise<DispatchResult> {
  // A URL that is still only a path has no host to send to (the request arrives here already
  // built, so a Base URL, if any, is already combined). Left alone, the path's first segment is
  // read as a host and the proxy answers "Could not resolve host: health" — so nothing is sent.
  const missingHost = describeMissingHost(request.url)
  if (missingHost) {
    return {
      request,
      response: { status: 0, statusText: missingHost, headers: {}, body: '', durationMs: 0 },
    }
  }

  // A file is picked per send and never kept: a File row or a Binary body without one (a reloaded tab,
  // a teammate's copy) can't be sent, and is said so rather than sent without its file.
  const missingFile = missingFileMessage(request)
  if (missingFile) {
    return {
      request,
      response: { status: 0, statusText: missingFile, headers: {}, body: '', durationMs: 0 },
    }
  }

  // Message-enrichment below (describeUnresolvedUrl) matches literal `{{var}}`/`{token}`
  // syntax — normalizing would percent-encode those braces away before the check ever
  // runs, so the original string is threaded through separately just for that lookup.
  const normalized: ExecutionRequest = { ...request, url: normalizeUrl(request.url) }
  // fetch refuses a GET with a body. The desktop app sends one from its main process (electron/httpGet.js),
  // whatever the host: the Postboy server can't reach a local or company host name, and isPrivateHost only
  // reads the address text. Without that sender, a public host goes through the server's proxy.
  const getWithBody = normalized.method === 'GET' && (normalized.body !== null || !!normalized.multipart?.length || !!normalized.binary)
  const viaDesktop = getWithBody && !!window.electronAPI?.sendGetWithBody
  const viaProxy = !viaDesktop && (!window.electronAPI || getWithBody) && !isPrivateHost(normalized.url)
  // The proxy refuses a file over 10 MB (20 MB in all): said here in plain words, not as its field-path validation text.
  if (viaProxy) {
    const sizes = requestFiles(request).map((f) => f.size)
    const tooBig = sizes.some((size) => size > MAX_UPLOAD_FILE_BYTES)
    const message = tooBig ? 'File over 10 MB: the Postboy server takes files up to 10 MB each' : sizes.reduce((a, b) => a + b, 0) > MAX_UPLOAD_TOTAL_BYTES ? 'Files over 20 MB in all: the Postboy server takes up to 20 MB per send' : null
    if (message) {
      return { request, response: { status: 0, statusText: message, headers: {}, body: '', durationMs: 0 } }
    }
  }
  if (getWithBody && !viaDesktop && !viaProxy) {
    return {
      request,
      response: { status: 0, statusText: GET_BODY_DIRECT_MESSAGE, headers: {}, body: '', durationMs: 0 },
    }
  }
  const waitMs = options.waitSeconds ? options.waitSeconds * 1000 : null
  const timeoutMs = viaProxy
    ? Math.max(DISPATCH_TIMEOUT_MS, (waitMs ?? 0) + PROXY_GRACE_MS)
    : waitMs ?? DISPATCH_TIMEOUT_MS
  const guard = createAbortGuard(timeoutMs, options.signal)
  try {
    return !viaProxy
      ? await dispatchDirect(normalized, request.url, guard, viaDesktop)
      : await dispatchViaProxy(normalized, request.url, guard, (options.credentialHeaders ?? []).filter(Boolean), options.waitSeconds)
  } finally {
    guard.dispose()
  }
}

const GET_BODY_DIRECT_MESSAGE =
  'A GET with a body can’t be sent directly to this address from a browser. Use the desktop app, or remove the body.'

/** Time outside the phases below this is rounding noise, not worth an "Other" row. */
const OTHER_TIMING_MIN_MS = 5

/**
 * Redirects / DNS / Connect / TLS / Wait / Download from the browser's own Resource Timing entry of a direct send.
 * The browser exposes the phases only when the target allows it (same-origin, or `Timing-Allow-Origin`);
 * otherwise they read 0, so this returns undefined and the plain time shows. The entry is named after the
 * requested URL, not `res.url`. Entries are ordered by `startTime`, so the first one at or after `start`
 * is this send's own even when a later send of the same URL has already finished. The entry never covers a
 * CORS preflight, so what the phases leave of `durationMs` is reported as `other`.
 */
async function readDirectTimings(url: string, start: number, durationMs: number): Promise<ResponseTimings | undefined> {
  if (typeof performance.getEntriesByName !== 'function') return undefined

  const findEntry = () =>
    (performance.getEntriesByName(url, 'resource') as PerformanceResourceTiming[]).find((e) => e.startTime >= start)
  let entry = findEntry()
  if (!entry) {
    // The browser may record the entry one task after the body has been read.
    await new Promise((resolve) => setTimeout(resolve, 0))
    entry = findEntry()
  }
  if (!entry || entry.requestStart <= 0 || entry.responseStart <= 0) return undefined

  const span = (from: number, to: number) => Math.max(0, Math.round(to - from))
  const hasTls = entry.secureConnectionStart > 0

  const phases = {
    redirects: span(entry.redirectStart, entry.redirectEnd), // both 0 without a redirect
    dns: span(entry.domainLookupStart, entry.domainLookupEnd),
    connect: span(entry.connectStart, hasTls ? entry.secureConnectionStart : entry.connectEnd),
    tls: hasTls ? span(entry.secureConnectionStart, entry.connectEnd) : null,
    wait: span(entry.requestStart, entry.responseStart),
    download: span(entry.responseStart, entry.responseEnd),
  }
  const other = Object.values(phases).reduce<number>((left, ms) => left - (ms ?? 0), durationMs)

  return { ...phases, ...(other > OTHER_TIMING_MIN_MS ? { other } : {}), direct: true }
}

/** One send with the renderer's own fetch, shaped like the desktop main process's answer. */
async function fetchDirect(url: string, init: RequestInit): Promise<DesktopResponse> {
  // The browser's timing buffer holds 250 entries and drops new ones once API calls and asset loads
  // fill it, so make room for this send's own. Not from a `resourcetimingbufferfull` handler: Node's
  // `performance` (the test environment) loops forever when that handler clears the buffer.
  performance.clearResourceTimings()
  const res = await fetch(url, init)
  // Bytes survive only through arrayBuffer(): text() would replace every invalid sequence.
  const bytes = new Uint8Array(await res.arrayBuffer())

  const headers: Record<string, string> = {}
  res.headers.forEach((value, key) => {
    headers[key] = value
  })

  return { status: res.status, statusText: res.statusText, headers, bytes }
}

function describeDirectFailure(err: unknown, url: string): string {
  const message = err instanceof Error ? err.message : 'Network Error'
  if (err instanceof DesktopSendError) {
    if (err.reason === 'connect') return describeConnectionFailure(url, true)
    if (err.reason === 'certificate') {
      return `Could not verify the server’s certificate (${message}). A GET with a body is only sent over HTTPS with a trusted certificate — use http://, or remove the body`
    }
    return message
  }
  return OPAQUE_FETCH_FAILURES.includes(message)
    ? describeConnectionFailure(url, Boolean(window.electronAPI))
    : message
}

async function dispatchDirect(
  request: ExecutionRequest,
  originalUrl: string,
  guard: AbortGuard,
  viaDesktop: boolean,
): Promise<DispatchResult> {
  const start = performance.now()

  // `no-store` because Chromium's HTTP cache lets one request per URL reach the network at a time: a
  // Workflow step's identical GETs would run one by one, and a race test would pass without a race.
  // It has a price: the browser also skips its CORS preflight cache, so a GET that needs a preflight
  // pays for one on every send, and the target receives `Cache-Control: no-cache` and `Pragma: no-cache`.
  // Other methods are never held back by the cache, so they keep the default.
  // The user's own conditional headers (If-None-Match, …) are still sent, and a 304 comes back as it is.
  const cache: RequestCache = request.method === 'GET' || request.method === 'HEAD' ? 'no-store' : 'default'
  const init: RequestInit = { method: request.method, headers: request.headers, signal: guard.signal, cache }
  if (request.binary) {
    init.body = getPickedFile(request.binary.fileId)
  } else if (request.multipart) {
    // fetch writes the Content-Type with the boundary itself, so none is passed.
    const form = new FormData()
    for (const part of request.multipart) {
      if (part.kind === 'file') {
        const file = getPickedFile(part.fileId)
        if (file) form.append(part.name, file, file.name)
      } else {
        form.append(part.name, part.value)
      }
    }
    init.body = form
  } else if (request.body !== null) {
    init.body = request.body
  }

  try {
    const res = viaDesktop
      ? await desktopGet(request.url, request.headers, init.body as BodyInit, guard.signal)
      : await fetchDirect(request.url, init)
    const { body, bodyBase64 } = decodeDirectBody(res.bytes, res.headers['content-type'] ?? null)
    const durationMs = Math.round(performance.now() - start)
    // The main process's send leaves no Resource Timing entry.
    const timings = viaDesktop ? undefined : await readDirectTimings(request.url, start, durationMs)

    return {
      request,
      response: {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
        body,
        ...(bodyBase64 ? { bodyBase64 } : {}),
        durationMs,
        ...(timings ? { timings } : {}),
      },
    }
  } catch (err) {
    const durationMs = Math.round(performance.now() - start)

    return {
      request,
      response: {
        status: 0,
        statusText: guard.describe() ?? describeUnresolvedUrl(originalUrl) ?? describeDirectFailure(err, request.url),
        headers: {},
        body: '',
        durationMs,
      },
    }
  }
}

/** A Form-data or Binary request as the proxy's multipart upload: its parts in order (or its one
 * `binary` file), the headers as one JSON text. */
function proxyUploadForm(request: ExecutionRequest, credentialHeaders: string[], waitSeconds?: number | null): FormData {
  const form = new FormData()
  if (waitSeconds) form.append('timeout_seconds', String(waitSeconds))
  form.append('method', request.method)
  form.append('url', request.url)
  form.append('headers', JSON.stringify(request.headers))
  credentialHeaders.forEach((name) => form.append('credential_headers[]', name))
  const binary = request.binary && getPickedFile(request.binary.fileId)
  if (binary) form.append('binary', binary, binary.name)
  ;(request.multipart ?? []).forEach((part, i) => {
    form.append(`parts[${i}][name]`, part.name)
    if (part.kind === 'file') {
      const file = getPickedFile(part.fileId)
      if (file) form.append(`parts[${i}][file]`, file, file.name)
    } else {
      form.append(`parts[${i}][value]`, part.value)
    }
  })
  return form
}

async function dispatchViaProxy(
  request: ExecutionRequest,
  originalUrl: string,
  guard: AbortGuard,
  credentialHeaders: string[],
  waitSeconds?: number | null,
): Promise<DispatchResult> {
  const start = performance.now()

  try {
    const response = await apiFetch<ExecutionResponse>('/proxy/dispatch', {
      method: 'POST',
      body: request.multipart || request.binary
        ? proxyUploadForm(request, credentialHeaders, waitSeconds)
        : JSON.stringify({
            ...request,
            ...(credentialHeaders.length > 0 ? { credential_headers: credentialHeaders } : {}),
            ...(waitSeconds ? { timeout_seconds: waitSeconds } : {}),
          }),
      signal: guard.signal,
    })

    return { request, response }
  } catch (err) {
    const durationMs = Math.round(performance.now() - start)
    const message = describeProxyFailure(err)

    return {
      request,
      response: {
        status: 0,
        statusText: guard.describe() ?? describeUnresolvedUrl(originalUrl) ?? message,
        headers: {},
        body: '',
        durationMs,
      },
    }
  }
}
