// URL-specific token parsing — distinct from the shared `variableChipParsing.ts`
// (which only recognizes `{{var}}` and is reused by non-URL fields like Headers/Body
// row editors, where a bare `{` is common JSON/text and must NOT be flagged). This
// module additionally recognizes single-brace `{token}`-style path parameters, which
// only ever make sense in a URL.

export type UrlTokenPart =
  | { type: 'text'; content: string }
  | { type: 'var'; key: string }
  | { type: 'pathParam'; token: string }

const TOKEN_REGEX = /\{\{([^}]+)}}|\{([^{}]+)}/g

/**
 * Splits a URL into text / resolved-variable-syntax / bare-path-param parts.
 * `{{key}}` (double-brace) is matched first at each position, so it is never
 * misclassified as a `pathParam` even though `{` alone would also match.
 */
export function parseUrlTokens(url: string): UrlTokenPart[] {
  const parts: UrlTokenPart[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  TOKEN_REGEX.lastIndex = 0
  while ((match = TOKEN_REGEX.exec(url)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: url.slice(lastIndex, match.index) })
    }
    if (match[1] !== undefined) {
      parts.push({ type: 'var', key: match[1].trim() })
    } else {
      parts.push({ type: 'pathParam', token: (match[2] ?? '').trim() })
    }
    lastIndex = TOKEN_REGEX.lastIndex
  }
  if (lastIndex < url.length) {
    parts.push({ type: 'text', content: url.slice(lastIndex) })
  }
  return parts
}

/** Pulls out just the `{{var}}` keys and bare `{token}` tokens found in a URL, in order of appearance. */
export function extractUrlTokens(url: string): { vars: string[]; pathParams: string[] } {
  const vars: string[] = []
  const pathParams: string[] = []
  for (const part of parseUrlTokens(url)) {
    if (part.type === 'var') vars.push(part.key)
    if (part.type === 'pathParam') pathParams.push(part.token)
  }
  return { vars, pathParams }
}

/**
 * Returns a client-authored, token-specific explanation of why a URL can't be
 * dispatched, or `null` if the URL contains no unresolved-variable/path-param syntax.
 * Unresolved `{{var}}` markers take priority over bare `{token}` ones, since a
 * left-in-place `{{var}}` (see `interpolation.ts`) is the more specific signal.
 */
export function describeUnresolvedUrl(url: string): string | null {
  const { vars, pathParams } = extractUrlTokens(url)

  if (vars.length > 0) {
    const list = vars.map((v) => `{{${v}}}`).join(', ')
    return `The URL contains unresolved variable${vars.length > 1 ? 's' : ''}: ${list}. Select an environment that defines ${vars.length > 1 ? 'them' : 'it'}, or check the Variables panel.`
  }

  if (pathParams.length > 0) {
    const list = pathParams.map((p) => `{${p}}`).join(', ')
    const example = pathParams[0]
    return `The URL contains an unresolved path parameter${pathParams.length > 1 ? 's' : ''}: ${list}. Use "{{${example}}}" syntax and set a value, e.g. via the Variables panel.`
  }

  return null
}

/**
 * Returns an explanation when a URL is only a path (`/health`) — no scheme and no host — so
 * it can never be sent: the request has no Base URL applied to it (none set for the project or
 * environment, or the chip is off) and nothing in the URL names a server. Without this the
 * path is read as a host and the failure surfaces as "Could not resolve host: health".
 * `null` for anything else (a full URL, `host:port/path`, a leftover `{{var}}`).
 */
export function describeMissingHost(url: string): string | null {
  const trimmed = url.trim()
  if (!/^\/(?!\/)/.test(trimmed)) return null
  const path = trimmed.split(/[?#]/)[0]
  return `This request has no host: the URL is only a path (${path}) and no Base URL is applied (none set, or the Base URL chip is off). Set a Base URL in Project Settings, or type a full URL.`
}

// Postman-style `:name` path params — a whole path segment starting with `:`
// (`/cart/:cart/items`). Only the path portion is scanned (never the query string or
// fragment), and the lookbehind requires a preceding `/`, so a port (`host:8080`) or a
// scheme (`https://`) never matches.
const PATH_PARAM_REGEX = /(?<=\/):([A-Za-z_][A-Za-z0-9_-]*)(?=[/?#]|$)/g

function splitPath(url: string): [path: string, rest: string] {
  const idx = url.search(/[?#]/)
  return idx === -1 ? [url, ''] : [url.slice(0, idx), url.slice(idx)]
}

/** Unique `:name` path param keys in a URL's path, in order of first appearance. */
export function extractPathParamKeys(url: string): string[] {
  const keys: string[] = []
  for (const match of splitPath(url)[0].matchAll(PATH_PARAM_REGEX)) {
    if (!keys.includes(match[1])) keys.push(match[1])
  }
  return keys
}

/** Replaces each `:name` segment with its value. A missing or empty value leaves `:name`
 * in place, so it's still reported as unresolved rather than silently sent. */
export function applyPathParams(url: string, values: Record<string, string | null> | null | undefined): string {
  if (!values) return url
  const [path, rest] = splitPath(url)
  const replaced = path.replace(PATH_PARAM_REGEX, (token, key: string) => {
    const value = Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null
    return typeof value === 'string' && value !== '' ? value : token
  })
  return replaced + rest
}

/** The values for exactly the `:name` keys `url` still contains (a key whose segment was
 * removed is dropped; a new key starts as ''), or `null` when the URL has none. */
export function pickPathParams(
  url: string,
  values: Record<string, string | null> | null | undefined,
): Record<string, string> | null {
  const keys = extractPathParamKeys(url)
  if (keys.length === 0) return null
  return Object.fromEntries(
    keys.map((key) => [key, (values && Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null) ?? '']),
  )
}
