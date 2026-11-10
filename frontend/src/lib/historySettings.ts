import { normalizeHeaderKey } from '@/lib/headerDedupe'
import { holdsMaskedValue } from '@/lib/scenarioRunRedaction'
import type { EndpointAuthType } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'
import { unwrapVariableKey } from '@/lib/interpolation'
import { DEFAULT_OAUTH2_TOKEN_VARIABLE } from '@/lib/oauth2'
import type { RequestHeader } from '@/types/request'

/** Where a History tab's Send goes and which headers it adds. As recorded: exactly the request the tab holds,
 *  to the address it holds. Current: the selected environment's address and the project's default headers are
 *  swapped in. The credential is a separate choice (`HistoryAuthMode`). Per tab, never saved to the endpoint. */
export type HistorySendMode = 'recorded' | 'current'

/** The credential a History tab's Send carries, apart from where it goes. `login`: the endpoint's own auth
 *  with the active login, as the endpoint's tab sends it. `own`: an auth the user sets in this tab (a token of
 *  their own). `none`: nothing is added, only the headers and parameters the tab holds. */
export type HistoryAuthMode = 'login' | 'own' | 'none'

/** The origin of an absolute http(s) address as scheme, host name and effective port, lower case
 *  (`https://api.example.com:443`; a default port is filled in, so `https://a.test` and `https://a.test:443` are
 *  one origin, and `http://a.test` is another), or `null` for anything else. The login is judged by this, not by
 *  the host name alone: another port or another scheme is another server (a token in cleartext). */
export function originKeyOf(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!parsed.hostname) return null
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80')
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}:${port}`
  } catch {
    return null
  }
}

/** The auth types a token of the user's own can be (the History tab's Auth form offers exactly these). */
export const OWN_TOKEN_TYPES: EndpointAuthType[] = ['bearer', 'basic', 'api_key', 'oauth2']

/** Whether an own-token draft holds anything to send yet: a Bearer token, a Basic username or password, an API
 *  key variable, or an OAuth 2.0 form that names its own token variable. An OAuth 2.0 form with no variable
 *  reads the default one (`oauth2_access_token`), which is where the project's own OAuth 2.0 login keeps its
 *  token, and Send only fetches when that variable is empty: it would send the project's token to any host. So
 *  OAuth 2.0 counts only with a variable of its own. */
function holdsOwnCredential(authType: EndpointAuthType, config: AuthConfig | null | undefined): boolean {
  if (authType === 'oauth2') {
    const variable = unwrapVariableKey(config?.token_variable ?? '')
    return variable !== '' && variable !== DEFAULT_OAUTH2_TOKEN_VARIABLE
  }
  if (!config) return false
  if (authType === 'bearer') return !!(config.token?.trim() || config.tokenVariable?.trim())
  if (authType === 'basic') return !!(config.username?.trim() || config.password?.trim())
  return !!config.keyVariable?.trim()
}

/** What a History tab's own-token choice sends: the tab's auth draft when it is one of the own-token types and
 *  holds something to send, and nothing when it is `inherit` (the project's login, which is a different choice),
 *  `none`, or an empty form (so an own token nobody has typed into neither sends a credential nor replaces the
 *  hidden one the recording holds). */
export function ownTokenAuth(authType: EndpointAuthType | undefined, authConfig: AuthConfig | null | undefined): { authType: EndpointAuthType | undefined; authConfig: AuthConfig | null | undefined } {
  return authType && OWN_TOKEN_TYPES.includes(authType) && holdsOwnCredential(authType, authConfig)
    ? { authType, authConfig }
    : { authType: 'none', authConfig: null }
}

/** Whether a recorded request holds a hidden credential: a header or query parameter that History masked as
 *  `[redacted]`. Such a request cannot authenticate as it stands. */
export function recordingHoldsHiddenCredential(request: { url: string; headers: Record<string, string> }): boolean {
  if (Object.values(request.headers).some((value) => holdsMaskedValue(value))) return true
  const query = request.url.split('#')[0].split('?').slice(1).join('?')
  return query.split('&').some((part) => holdsMaskedValue(part.slice(part.indexOf('=') + 1)))
}

/** What a History tab sends as its credential until the user picks one: the current login when the recording's
 *  own credential is hidden and a login can be sent (a hidden credential replayed as it stands is a certain 401),
 *  else an auth of the user's own in this tab, nothing for a recording that carried no credential. */
export function defaultHistoryAuthMode(input: { hiddenCredential: boolean; loginAvailable: boolean }): HistoryAuthMode {
  if (!input.hiddenCredential) return 'none'
  return input.loginAvailable ? 'login' : 'own'
}

/** Why Use current settings did not swap the address: the recorded host belongs to none of the project's
 *  environments (so it is kept), or the selected environment has no address to swap in. */
export type AddressNote = 'not-an-environment' | 'no-current-address'

const ORIGIN = /^https?:\/\/[^/?#\s]+/i

/** The host name alone, lower case: scheme and port don't matter when asking whether two addresses belong to
 *  the same environment. `null` for anything that is not an absolute address. */
export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase() || null
  } catch {
    return null
  }
}

/** An absolute address without its scheme and host (`/api/users?page=2`), or `null` when it has none. */
export function withoutOrigin(url: string): string | null {
  const match = url.match(ORIGIN)
  if (!match) return null
  const rest = url.slice(match[0].length)
  return rest.startsWith('/') ? rest : `/${rest}`
}

/** The address Use current settings hands to the request builder, which applies the selected environment's Base URL
 *  to a path exactly as an endpoint Send does. A recorded absolute address whose host is one of the project's
 *  environments is reduced to its path, so that Base URL replaces the host. Any other address stays as it is:
 *  a typed path, an address with a `{{variable}}` in its host, a host no environment owns (named by the note), and
 *  an address the selected environment has no Base URL to replace it with. While the environments are still
 *  loading nothing is decided: the address stays and no note is made. */
export function swapAddress(
  url: string,
  context: { environmentHosts: string[]; hostsSettled: boolean; baseResolves: boolean },
): { url: string; note: AddressNote | null } {
  const path = withoutOrigin(url)
  const host = hostnameOf(url)
  if (path === null || host === null) return { url, note: null }
  if (!context.environmentHosts.includes(host)) return { url, note: context.hostsSettled ? 'not-an-environment' : null }
  if (!context.baseResolves) return { url, note: context.hostsSettled ? 'no-current-address' : null }
  return { url: path, note: null }
}

/** The enabled rows that hold a hidden value (`[redacted]`) under a name the chosen settings send themselves
 *  (the login's credential header, a project default header): the current settings replace them, so they are
 *  neither sent nor left to stop Send. */
export function replacedHiddenHeaders(headers: RequestHeader[], sentNames: string[]): RequestHeader[] {
  const names = new Set(sentNames.map((name) => normalizeHeaderKey(name)))
  return headers.filter((h) => h.enabled && h.key.trim() !== '' && holdsMaskedValue(h.value) && names.has(normalizeHeaderKey(h.key)))
}

/** The address without the query parameters the chosen settings send themselves (the login's API key) that the
 *  recording holds as a hidden value. `removed` names them. */
export function withoutReplacedQuery(url: string, sentNames: string[]): { url: string; removed: string[] } {
  if (sentNames.length === 0) return { url, removed: [] }
  const hashAt = url.indexOf('#')
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt)
  const hash = hashAt === -1 ? '' : url.slice(hashAt)
  const queryAt = beforeHash.indexOf('?')
  if (queryAt === -1) return { url, removed: [] }
  const removed: string[] = []
  const kept = beforeHash.slice(queryAt + 1).split('&').filter((part) => {
    if (part === '') return true
    const eq = part.indexOf('=')
    const key = eq === -1 ? part : part.slice(0, eq)
    const value = eq === -1 ? '' : part.slice(eq + 1)
    if (sentNames.includes(key) && holdsMaskedValue(value)) {
      removed.push(key)
      return false
    }
    return true
  })
  if (removed.length === 0) return { url, removed }
  return { url: beforeHash.slice(0, queryAt) + (kept.length > 0 ? `?${kept.join('&')}` : '') + hash, removed }
}

/** Who sends the authentication in Use current settings, in words: `null` when none is added. The login's
 *  own name when there is one, never its token. */
export function describeAuthSource(
  endpointAuthType: EndpointAuthType | null | undefined,
  inherited: { authType: EndpointAuthType | null | undefined; login: { name: string } | null },
): string | null {
  if (!endpointAuthType || endpointAuthType === 'none') return null
  if (endpointAuthType === 'inherit') {
    if (!inherited.authType || inherited.authType === 'none' || inherited.authType === 'inherit') return null
    return inherited.login ? `your ${inherited.login.name} login` : 'your login'
  }
  return "the endpoint's own authentication"
}

function addressOnly(url: string): string {
  const cut = url.search(/[?#]/)
  return cut === -1 ? url : url.slice(0, cut)
}

function environmentSuffix(name: string | null): string {
  return name === null ? '' : ` (${name})`
}

export interface CurrentSettingsInput {
  /** The resolved address Send would use as recorded, and with the current settings. Their query strings are never printed. */
  recordedUrl: string
  currentUrl: string
  /** The project environment that owns each address's host, when one does. */
  recordedEnvironment: string | null
  currentEnvironment: string | null
  addressNote: AddressNote | null
  /** `describeAuthSource`: who sends the authentication, `null` when none is added. */
  authSource: string | null
  /** The header and query parameter names that authentication sends. */
  authHeaderNames: string[]
  authQueryNames: string[]
  /** The project's default header names that Send adds. */
  defaultHeaderNames: string[]
  /** The hidden recorded rows the settings replaced. */
  replacedHeaderNames: string[]
  replacedQueryNames: string[]
  /** The header names and query parameter names each request carries. */
  recordedHeaderNames: string[]
  currentHeaderNames: string[]
  recordedQueryNames: string[]
  currentQueryNames: string[]
}

/** One plain-words line for each thing Use current settings swapped in, for the What changed list. Names the
 *  header or parameter and where it now comes from; never a value (a login's token, a default header's value,
 *  the query string of an address). */
export function describeCurrentSettings(input: CurrentSettingsInput): string[] {
  const lines: string[] = []
  const recorded = addressOnly(input.recordedUrl)
  const current = addressOnly(input.currentUrl)
  if (current !== recorded) {
    lines.push(`Address: changed from ${recorded}${environmentSuffix(input.recordedEnvironment)} to ${current}${environmentSuffix(input.currentEnvironment)}`)
  } else if (input.addressNote === 'not-an-environment') {
    lines.push("Address: your recorded address isn't one of your environments, so it is kept")
  } else if (input.addressNote === 'no-current-address') {
    lines.push('Address: the selected environment has no address to swap in, so the recorded address is kept')
  }

  const norm = (names: string[]) => new Set(names.map((name) => normalizeHeaderKey(name)))
  const auth = norm(input.authHeaderNames)
  const defaults = norm(input.defaultHeaderNames)
  const recordedHeaders = norm(input.recordedHeaderNames)
  const replaced = norm(input.replacedHeaderNames)
  for (const name of input.replacedHeaderNames) {
    if (auth.has(normalizeHeaderKey(name))) lines.push(`${name}: hidden in History; now sent with ${input.authSource ?? 'your login'}`)
    else if (defaults.has(normalizeHeaderKey(name))) lines.push(`Header ${name}: hidden in History; now sent from your project's default headers`)
  }
  const seen = new Set<string>()
  for (const name of input.currentHeaderNames) {
    const key = normalizeHeaderKey(name)
    if (seen.has(key) || recordedHeaders.has(key) || replaced.has(key)) continue
    seen.add(key)
    if (auth.has(key)) lines.push(`${name}: now sent with ${input.authSource ?? 'your login'}`)
    else if (defaults.has(key)) lines.push(`Header ${name}: added from your project's default headers`)
  }

  for (const name of input.replacedQueryNames) {
    lines.push(`Parameter ${name}: hidden in History; now sent with ${input.authSource ?? 'your login'}`)
  }
  for (const name of input.authQueryNames) {
    if (input.currentQueryNames.includes(name) && !input.recordedQueryNames.includes(name) && !input.replacedQueryNames.includes(name)) {
      lines.push(`Parameter ${name}: now sent with ${input.authSource ?? 'your login'}`)
    }
  }
  return lines
}

/** The query parameter names of an address. */
export function queryNamesOf(url: string): string[] {
  const hashAt = url.indexOf('#')
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt)
  const queryAt = beforeHash.indexOf('?')
  if (queryAt === -1) return []
  return beforeHash
    .slice(queryAt + 1)
    .split('&')
    .filter(Boolean)
    .map((part) => (part.includes('=') ? part.slice(0, part.indexOf('=')) : part))
}
