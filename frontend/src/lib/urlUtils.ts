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
