import { BODY_METHODS } from '@/lib/constants'
import { serializeFormRowsToJson, serializeUrlencodedRowsToBody } from '@/lib/serializeBody'
import { serializeBinaryBody, serializeMultipartRows } from '@/lib/multipartBody'
import { getParamsBasePath } from '@/lib/urlUtils'
import type { EndpointBodyMode, HttpMethod, QueryParamRow } from '@/types/endpoint'
import type { FormBodyRow, MultipartRow } from '@/types/request'

/** A Base URL the project resolves to in one environment (`null`: with no environment
 *  selected), absolute and without a trailing slash (`useEnvironmentBaseUrlEntries`). */
export interface EnvironmentBaseUrl {
  environmentId: string | null
  baseUrl: string
}

/** Where a Scratchpad URL lands once saved as an endpoint of a project. */
export interface ScratchpadSaveTarget {
  /** The path the endpoint stores: relative to the project's Base URL when the URL starts
   *  with it, else the URL as typed, so the saved request still goes where it went. */
  path: string
  /** The Base URL the path was taken off (`null` when the full URL is kept). */
  baseUrl: string | null
  /** The environment to select so that Base URL is the one Send resolves; `null` when the
   *  current selection already resolves it. */
  switchToEnvironmentId: string | null
}

function startsWithBase(url: string, base: string): boolean {
  const lowerUrl = url.toLowerCase()
  const lowerBase = base.toLowerCase()
  return lowerUrl === lowerBase || lowerUrl.startsWith(`${lowerBase}/`)
}

function remainder(url: string, base: string): string {
  return url.slice(base.length) || '/'
}

/**
 * Decides how a Scratchpad URL (without its query string) is saved into a project
 * (UX-scratchpad-save-flow). An endpoint's path is relative to the project's Base URL, so a
 * URL that starts with that Base URL keeps only the rest; when the Base URL is a variable
 * (`{{apiHost}}`), the environment it resolves to that host in is selected, preferring the
 * current one. A URL no Base URL matches is saved whole, so it never moves to another host.
 */
export function scratchpadSaveTarget(
  url: string,
  rawBaseUrl: string | null,
  entries: EnvironmentBaseUrl[],
  currentEnvironmentId: string | null,
): ScratchpadSaveTarget {
  const trimmed = url.trim()
  const raw = (rawBaseUrl ?? '').trim().replace(/\/+$/, '')
  // Typed with the Base URL itself (`{{apiHost}}/books`): relative in every environment.
  if (raw && startsWithBase(trimmed, raw)) {
    return { path: remainder(trimmed, raw), baseUrl: raw, switchToEnvironmentId: null }
  }
  const matches = entries
    .filter((e) => startsWithBase(trimmed, e.baseUrl))
    .sort((a, b) => b.baseUrl.length - a.baseUrl.length)
  const pick =
    matches.find((m) => m.environmentId === currentEnvironmentId) ??
    matches.find((m) => m.environmentId !== null)
  if (!pick) return { path: trimmed, baseUrl: null, switchToEnvironmentId: null }
  return {
    path: remainder(trimmed, pick.baseUrl),
    baseUrl: pick.baseUrl,
    switchToEnvironmentId: pick.environmentId === currentEnvironmentId ? null : pick.environmentId,
  }
}

/** Query params written in the URL, kept as typed so `{{variables}}` survive. */
export function queryParamsFromUrl(url: string): QueryParamRow[] {
  const qIdx = url.indexOf('?')
  if (qIdx === -1) return []
  return url
    .slice(qIdx + 1)
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eqIdx = pair.indexOf('=')
      return {
        key: eqIdx === -1 ? pair : pair.slice(0, eqIdx),
        value: eqIdx === -1 ? '' : pair.slice(eqIdx + 1),
        enabled: true,
      }
    })
}

/** The Scratchpad URL without its query string. */
export function scratchpadUrlPath(url: string): string {
  return getParamsBasePath(url.trim())
}

/** The body a save stores, from the mode the Scratchpad's Body tab is in — the same rows
 *  Send dispatches (`useExecuteRequest`). A method without a body stores none. */
export function scratchpadBody(
  method: HttpMethod,
  bodyMode: EndpointBodyMode | undefined,
  rawBody: string,
  formRows: FormBodyRow[] | undefined,
  urlencodedRows: FormBodyRow[] | undefined,
  multipartRows?: MultipartRow[],
): { body: string | null; body_mode: EndpointBodyMode | null } {
  if (!BODY_METHODS.has(method)) return { body: null, body_mode: null }
  const mode = bodyMode ?? 'form'
  const body =
    mode === 'form'
      ? serializeFormRowsToJson(formRows ?? [])
      : mode === 'urlencoded'
        ? serializeUrlencodedRowsToBody(urlencodedRows ?? [])
        : mode === 'multipart'
          ? serializeMultipartRows(multipartRows ?? [])
          : mode === 'binary'
            ? serializeBinaryBody(multipartRows ?? [])
            : rawBody
  return { body: body.trim() ? body : null, body_mode: mode }
}

/** Whether a header row is an Authorization header (whatever its case or spacing). */
export function isAuthorizationHeader(key: string): boolean {
  return key.trim().toLowerCase() === 'authorization'
}

/**
 * The auth a saved Scratchpad request gets. A path on the project's Base URL inherits the
 * project's auth, like any new endpoint. A full URL the project's Base URL doesn't cover gets
 * none: the project's credentials belong to its own host, and Send attaches inherited auth to
 * an absolute URL too. A project with no Base URL at all only has full URLs, so its auth is
 * meant for them and is inherited.
 */
export function scratchpadAuthType(target: ScratchpadSaveTarget, projectBaseUrl: string | null): 'inherit' | 'none' {
  return !target.baseUrl && (projectBaseUrl ?? '').trim() ? 'none' : 'inherit'
}
