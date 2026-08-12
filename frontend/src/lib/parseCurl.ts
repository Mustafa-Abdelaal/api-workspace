export type ParsedCurlBodyMode = 'raw' | 'form'
export type ParsedCurlAuthType = 'none' | 'bearer' | 'basic'

export interface ParsedCurlParam {
  key: string
  value: string
  enabled: boolean
}

export interface ParsedCurlAuthConfig {
  token?: string
  username?: string
  password?: string
}

export interface ParsedCurl {
  method: string
  url: string
  headers: Record<string, string>
  body: string | null
  bodyMode: ParsedCurlBodyMode
  params: ParsedCurlParam[]
  authType: ParsedCurlAuthType
  authConfig: ParsedCurlAuthConfig | null
}

/**
 * Parse a cURL command string into a structured object.
 * Handles the most common flags used in browser DevTools, Postman exports,
 * and API documentation. Unknown flags are silently ignored.
 */
export function parseCurl(input: string): ParsedCurl {
  const tokens = tokenize(normalizeSmartQuotes(input.trim()))

  let method = 'GET'
  let url = ''
  const headers: Record<string, string> = {}
  let body: string | null = null
  let hasExplicitMethod = false
  let basicCredentials: string | null = null
  const urlEncodedParts: string[] = []

  const formParts: string[] = []

  let i = 0
  if (tokens[0]?.toLowerCase() === 'curl') i++

  while (i < tokens.length) {
    const tok = tokens[i]

    if (tok === '-X' || tok === '--request') {
      method = tokens[++i] ?? 'GET'
      hasExplicitMethod = true
    } else if (tok === '-H' || tok === '--header') {
      const raw = tokens[++i] ?? ''
      const colon = raw.indexOf(':')
      if (colon !== -1) {
        const key = raw.slice(0, colon).trim()
          headers[key] = raw.slice(colon + 1).trim()
      }
    } else if (
      tok === '-d' ||
      tok === '--data' ||
      tok === '--data-raw' ||
      tok === '--data-ascii' ||
      tok === '--data-binary'
    ) {
      body = tokens[++i] ?? null
    } else if (tok === '--form' || tok === '-F') {
      formParts.push(tokens[++i] ?? '')
    } else if (tok === '--url') {
      url = tokens[++i] ?? ''
    } else if (tok === '-b' || tok === '--cookie') {
      headers['Cookie'] = tokens[++i] ?? ''
    } else if (tok === '-u' || tok === '--user') {
      basicCredentials = tokens[++i] ?? null
    } else if (tok === '-G' || tok === '--get') {
      // -G sends --data as query params; method stays GET
      if (!hasExplicitMethod) method = 'GET'
    } else if (tok === '--data-urlencode') {
      urlEncodedParts.push(tokens[++i] ?? '')
    } else if (
      tok === '--compressed' ||
      tok === '-s' || tok === '--silent' ||
      tok === '-L' || tok === '--location' ||
      tok === '-v' || tok === '--verbose'
    ) {
      // silently ignored
    } else if (!tok.startsWith('-') && !url) {
      url = tok
    }

    i++
  }

  if (formParts.length > 0) {
    body = formParts.join('&')
  }

  if (body && !hasExplicitMethod) {
    method = 'POST'
  }

  // ── Extract params from URL query string ─────────────────────────────────────
  const params: ParsedCurlParam[] = []
  let cleanUrl = url

  const qIdx = url.indexOf('?')
  if (qIdx !== -1) {
    cleanUrl = url.slice(0, qIdx)
    const qs = url.slice(qIdx + 1).replace(/#.*$/, '') // strip fragment
    for (const pair of qs.split('&')) {
      if (!pair) continue
      const eqIdx = pair.indexOf('=')
      try {
        params.push(
          eqIdx !== -1
            ? { key: decodeURIComponent(pair.slice(0, eqIdx)), value: decodeURIComponent(pair.slice(eqIdx + 1)), enabled: true }
            : { key: decodeURIComponent(pair), value: '', enabled: true },
        )
      } catch {
        params.push(eqIdx !== -1
          ? { key: pair.slice(0, eqIdx), value: pair.slice(eqIdx + 1), enabled: true }
          : { key: pair, value: '', enabled: true })
      }
    }
  }

  // -G --data-urlencode adds query params
  for (const part of urlEncodedParts) {
    const eqIdx = part.indexOf('=')
    params.push(
      eqIdx !== -1
        ? { key: part.slice(0, eqIdx), value: part.slice(eqIdx + 1), enabled: true }
        : { key: part, value: '', enabled: true },
    )
  }

  // ── Derive auth from -u flag or Authorization header ─────────────────────────
  let authType: ParsedCurlAuthType = 'none'
  let authConfig: ParsedCurlAuthConfig | null = null

  if (basicCredentials) {
    const colonIdx = basicCredentials.indexOf(':')
    authType = 'basic'
    authConfig = {
      username: colonIdx !== -1 ? basicCredentials.slice(0, colonIdx) : basicCredentials,
      password: colonIdx !== -1 ? basicCredentials.slice(colonIdx + 1) : '',
    }
  } else {
    const authHeader = headers['Authorization'] ?? headers['authorization']
    if (authHeader) {
      if (authHeader.startsWith('Bearer ')) {
        authType = 'bearer'
        authConfig = { token: authHeader.slice(7) }
      } else if (authHeader.startsWith('Basic ')) {
        authType = 'basic'
        try {
          const decoded = atob(authHeader.slice(6))
          const colonIdx = decoded.indexOf(':')
          authConfig = {
            username: colonIdx !== -1 ? decoded.slice(0, colonIdx) : decoded,
            password: colonIdx !== -1 ? decoded.slice(colonIdx + 1) : '',
          }
        } catch {
          authConfig = {}
        }
      }
    }
  }

  // ── Infer bodyMode: --form flags take precedence over Content-Type ───────────
  const contentType = (headers['Content-Type'] ?? headers['content-type'] ?? '').toLowerCase()
  const bodyMode: ParsedCurlBodyMode =
    formParts.length > 0 || contentType.includes('application/x-www-form-urlencoded') ? 'form' : 'raw'

  return {
    method: method.toUpperCase(),
    url: cleanUrl,
    headers,
    body,
    bodyMode,
    params,
    authType,
    authConfig,
  }
}

// Rich-text sources (Notes, Word, some chat clients) auto-convert straight quotes to
// curly ones as the user types/edits — curl itself never emits these, but pasting a
// curl command that was drafted in such an app silently breaks tokenize()'s quote
// tracking, since it only matches literal '/". Normalize before tokenizing.
function normalizeSmartQuotes(input: string): string {
  return input.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
}

/** Decode a `key=value&key=value` string into pairs — same decoding as the URL query-string parsing above. */
export function parseFormBody(raw: string): { key: string; value: string }[] {
  const pairs: { key: string; value: string }[] = []
  for (const part of raw.split('&')) {
    if (!part) continue
    const eqIdx = part.indexOf('=')
    try {
      pairs.push(
        eqIdx !== -1
          ? { key: decodeURIComponent(part.slice(0, eqIdx)), value: decodeURIComponent(part.slice(eqIdx + 1)) }
          : { key: decodeURIComponent(part), value: '' },
      )
    } catch {
      pairs.push(eqIdx !== -1
        ? { key: part.slice(0, eqIdx), value: part.slice(eqIdx + 1) }
        : { key: part, value: '' })
    }
  }
  return pairs
}

/** Split a shell command string into tokens, respecting single/double quotes and backslash escapes. */
function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let inSingle = false
  let inDouble = false
  let i = 0

  while (i < input.length) {
    const ch = input[i]

    if (ch === '\\' && !inSingle) {
      i++
      // Line continuation: backslash followed by newline → skip both
      if (input[i] === '\n' || input[i] === '\r') {
        i++
        continue
      }
      current += input[i] ?? ''
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble
    } else if ((ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') && !inSingle && !inDouble) {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }

    i++
  }

  if (current) tokens.push(current)
  return tokens
}
