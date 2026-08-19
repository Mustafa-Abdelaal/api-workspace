// Header names browsers refuse to let script code set via `fetch()`/`XMLHttpRequest`
// (the Fetch spec's "forbidden request-header name" list, plus the `Proxy-`/`Sec-`
// prefixes) — `dispatchDirect` (`requestDispatcher.ts`) passes `request.headers`
// straight into `fetch()`'s `RequestInit`, so any of these are silently dropped with
// no error surfaced anywhere (audit F-H5). This module only classifies a header name;
// it doesn't change what's actually sent.
const FORBIDDEN_HEADER_NAMES = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'permissions-policy',
  'referer',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'via',
])

const FORBIDDEN_HEADER_PREFIXES = ['proxy-', 'sec-']

export function isForbiddenHeaderName(key: string): boolean {
  const normalized = key.trim().toLowerCase()
  if (!normalized) return false
  return (
    FORBIDDEN_HEADER_NAMES.has(normalized) ||
    FORBIDDEN_HEADER_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  )
}
