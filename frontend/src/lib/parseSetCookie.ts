export interface ParsedCookie {
  name: string
  value: string
  domain: string | null
  path: string | null
  /** Expires date text, or `Max-Age=<seconds>` when a max age was sent. */
  expires: string | null
  secure: boolean
  httpOnly: boolean
  sameSite: string | null
}

/** One `Set-Cookie` header value → its parts; null when it has no `name=value` pair. */
export function parseSetCookie(line: string): ParsedCookie | null {
  const [pair, ...attributes] = line.split(';')
  const eq = pair.indexOf('=')
  if (eq <= 0) return null
  const cookie: ParsedCookie = {
    name: pair.slice(0, eq).trim(),
    value: pair.slice(eq + 1).trim(),
    domain: null,
    path: null,
    expires: null,
    secure: false,
    httpOnly: false,
    sameSite: null,
  }
  if (!cookie.name) return null
  let maxAge: string | null = null
  for (const attribute of attributes) {
    const at = attribute.indexOf('=')
    const key = (at === -1 ? attribute : attribute.slice(0, at)).trim().toLowerCase()
    const value = at === -1 ? '' : attribute.slice(at + 1).trim()
    if (key === 'domain') cookie.domain = value || null
    else if (key === 'path') cookie.path = value || null
    else if (key === 'expires') cookie.expires = value || null
    else if (key === 'max-age') maxAge = value || null
    else if (key === 'secure') cookie.secure = true
    else if (key === 'httponly') cookie.httpOnly = true
    else if (key === 'samesite') cookie.sameSite = value || null
  }
  // Max-Age wins over Expires for a browser, so it is what the table shows when both come.
  if (maxAge) cookie.expires = `Max-Age=${maxAge}`
  return cookie
}

/** The response's cookies: the proxy joins several `Set-Cookie` values with a newline. */
export function parseResponseCookies(headers: Record<string, string>): ParsedCookie[] {
  const entry = Object.entries(headers).find(([name]) => name.toLowerCase() === 'set-cookie')
  if (!entry) return []
  return entry[1]
    .split('\n')
    .map((line) => parseSetCookie(line))
    .filter((cookie): cookie is ParsedCookie => cookie !== null)
}
