import { normalizeHeaderKey } from '@/lib/headerDedupe'
import { holdsMaskedValue } from '@/lib/scenarioRunRedaction'
import type { EndpointAuthType } from '@/types/endpoint'
import type { RequestHeader } from '@/types/request'

/** What a History tab's Send goes out with. As recorded: exactly the request the tab holds, to the address it
 *  holds. Current settings: the selected environment's address, the active login's auth and the project's
 *  default headers are swapped in. Per tab, never saved to the endpoint. */
export type HistorySendMode = 'recorded' | 'current'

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

/** The sentence under a History tab's address saying what Send adds with the current settings: only what is
 *  really added (authentication from `describeAuthSource`, none when the Base URL is switched off; the
 *  project's enabled default headers), or that nothing is. */
export function describeSettingsAdded(authSource: string | null, hasDefaultHeaders: boolean): string {
  const parts: string[] = []
  if (authSource) parts.push(authSource.startsWith('your ') ? `${authSource}'s authentication` : authSource)
  if (hasDefaultHeaders) parts.push("the project's default headers")
  return parts.length === 0 ? 'Nothing is added from your settings.' : `It goes with ${parts.join(' and ')}.`
}

/** The hidden-value fields of a paused Send that the current settings would replace: a header named like one
 *  the login's authentication or a project default header sends, or a query parameter named like the login's
 *  API key (`replaced` is what `useExecuteRequest` reports for the current settings). */
export function pausedFieldsReplacedBy<F extends { name: string; location: 'body' | 'headers' | 'params' }>(
  fields: F[],
  replaced: { headerNames: string[]; queryNames: string[] },
): F[] {
  const headers = new Set(replaced.headerNames.map((name) => normalizeHeaderKey(name)))
  return fields.filter((f) =>
    (f.location === 'headers' && headers.has(normalizeHeaderKey(f.name))) || (f.location === 'params' && replaced.queryNames.includes(f.name)))
}

/** The sentence a paused Send offers as the way out of a hidden credential: the current settings add the
 *  login's authentication (named by `authSource`, `describeAuthSource`) and/or the project's default headers. */
export function describeCurrentSettingsOffer(authSource: string | null, addsAuth: boolean, addsDefaultHeaders: boolean): string {
  const parts: string[] = []
  if (addsAuth) parts.push(authSource ? (authSource.startsWith('your ') ? `${authSource}'s authentication` : authSource) : 'authentication')
  if (addsDefaultHeaders) parts.push("the project's default headers")
  return `Or send it with your current settings, which add ${parts.join(' and ')} instead.`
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
