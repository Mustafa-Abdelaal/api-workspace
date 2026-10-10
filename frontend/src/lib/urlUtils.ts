function isIPv4PrivateOrLoopback(hostname: string): boolean {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
  if (!match) return false
  const a = Number(match[1])
  const b = Number(match[2])
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 10) return true // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local
  return false
}

function isIPv6PrivateOrLoopback(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '')
  if (host === '::1') return true // loopback
  if (/^fe[89ab][0-9a-f]:/.test(host)) return true // fe80::/10 link-local
  if (/^f[cd][0-9a-f]{2}:/.test(host)) return true // fc00::/7 unique local
  return false
}

/**
 * True for localhost, loopback, and RFC1918/link-local/unique-local addresses —
 * anything the backend's own SSRF guard (ProxyService::guardIp) would reject anyway,
 * and which the backend couldn't reach on the user's network even if it didn't.
 * Used to route these requests directly from the browser instead of through the proxy.
 */
export function isPrivateHost(url: string): boolean {
  let hostname: string
  try {
    hostname = new URL(url).hostname.toLowerCase()
  } catch {
    return false
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true
  if (isIPv4PrivateOrLoopback(hostname)) return true
  if (hostname.startsWith('[')) return isIPv6PrivateOrLoopback(hostname)
  return false
}

export function getParamsBasePath(url: string): string {
  const qIdx = url.indexOf('?')
  return qIdx === -1 ? url : url.slice(0, qIdx)
}

/** Pathname of the resolved base URL, trailing slash stripped. '' if unresolvable (e.g. an unresolved {{var}}). */
export function getBasePathname(base: string): string {
  if (!base) return ''
  try {
    return new URL(base).pathname.replace(/\/+$/, '')
  } catch {
    return ''
  }
}

/** If `path` already starts with the base URL's own path segment, strip it. */
export function stripBaseOverlap(path: string, basePathname: string): string {
  if (!basePathname || basePathname === '/') return path
  if (path === basePathname) return '/'
  if (path.startsWith(`${basePathname}/`)) return path.slice(basePathname.length)
  return path
}

/**
 * Combine base URL + path, handling overlap like a real URL resolver.
 * Single source of truth for both the URL bar's preview and the actual sent request —
 * a prior version duplicated this logic and the two implementations drifted apart.
 */
export function combineBaseAndPath(baseUrl: string, path: string): string {
  if (!baseUrl) return path
  // Unresolved variable (e.g. {{baseUrl}}) — can't compute full URL
  if (/^\{\{[^}]+}}$/.test(baseUrl.trim())) return `${baseUrl}${path}`
  try {
    const base = new URL(baseUrl)
    const basePath = base.pathname.replace(/\/+$/, '')
    // If path already contains the base path, strip the overlap
    const relativePath = stripBaseOverlap(path, basePath)
    // Ensure single slash between base and path
    const baseWithSlash = base.href.endsWith('/') ? base.href : base.href + '/'
    // Avoid double slash if relativePath starts with /
    const combinedPath = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath
    return `${baseWithSlash}${combinedPath}`
  } catch {
    // Invalid base URL — fall back to naive concat
    return `${baseUrl}${path}`
  }
}

/**
 * Appends already-resolved (interpolated, encoded) query params to a URL string,
 * respecting whether it already has a query string. Single source of truth for the
 * three request builders (single-request Send, Workflow real run, Workflow dry run)
 * that each append both endpoint-defined params and query-param API-key auth
 * (2026-08-17 audit F-A3) — a prior version of this appended params inline in each
 * builder, matching `combineBaseAndPath`'s own "don't let three implementations drift"
 * rationale above.
 */
export function appendQueryParams(url: string, params: Record<string, string>): string {
  const entries = Object.entries(params)
  if (entries.length === 0) return url
  const separator = url.includes('?') ? '&' : '?'
  const qs = entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')
  return url + separator + qs
}

/**
 * What the URL bar's Base URL chip shows for a resolved base URL: the scheme and any
 * trailing slash dropped, the host and path kept (`https://api.example.com/v1/` →
 * `api.example.com/v1`). A value that still holds an unresolved `{{variable}}` is
 * returned as written (trimmed), never shaped into something that looks like a host.
 */
export function formatBaseUrlHost(baseUrl: string): string {
  const trimmed = baseUrl.trim()
  if (hasUnresolvedVariable(trimmed)) return trimmed
  return trimmed.replace(/^[a-z][a-z\d+.-]*:\/\//i, '').replace(/\/+$/, '')
}

/** True when `value` still contains a `{{variable}}` token after interpolation. */
export function hasUnresolvedVariable(value: string): boolean {
  return /\{\{[^}]*}}/.test(value)
}
