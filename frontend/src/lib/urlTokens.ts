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
