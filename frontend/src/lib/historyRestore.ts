import { HTTP_METHODS } from '@/lib/constants'
import { DYNAMIC_VARIABLES, HELD_MARKER_SOURCE, holdDynamicMarkers } from '@/lib/dynamicVariables'
import { parseFormBody } from '@/lib/parseCurl'
import { REDACTED_HEADER_VALUE, normalizeHeaderKey } from '@/lib/headerDedupe'
import { holdsMaskedValue, redactSharedRequestBody, redactSharedUrl, secretVariableValues } from '@/lib/scenarioRunRedaction'
import { jsonValueToFormRow, serializeFormRowsToJson, serializeUrlencodedRowsToBody } from '@/lib/serializeBody'
import type { SecretKeyTest } from '@/lib/secretVariables'
import type { HttpMethod, QueryParamRow } from '@/types/endpoint'
import type { FormBodyRow, MultipartRow, RequestHeader } from '@/types/request'
import { newBinaryRow, partsToMultipartRows, serializeBinaryBody } from '@/lib/multipartBody'
import type { JournalEntry } from '@/types/execution'
import type { KeptHiddenValue } from './requestChanges'

/**
 * Turns a recorded History entry back into an endpoint tab's draft ("Load into Run").
 *
 * History records the request exactly as it went over the wire: an absolute URL with the
 * Base URL and path-param values baked in, every `{{variable}}` resolved, and project
 * default / auth headers merged in (Authorization masked). Copying that into the draft
 * verbatim — as Load into Run used to — meant a Save would persist the resolved URL,
 * secrets and injected headers onto the endpoint. Instead this:
 *
 * - keeps the endpoint's own path template and reads path-param and query values out of
 *   the recorded URL;
 * - drops what the request builder injects on its own (project default headers, the
 *   auth header / query param, the default Content-Type) and masked `[redacted]` query values;
 * - puts the tab's own header row back for a masked header; with none (and no auth or default
 *   adding it) the row keeps `[redacted]`, so Send's note names it;
 * - puts the current draft's own value back where the recorded body holds a masked
 *   credential (HIST-MASK-REQ), so a login's `{{password}}` row is sent again, not `[redacted]`;
 * - keeps the current draft's `{{template}}` wherever it still resolves to the recorded
 *   value, so an unchanged variable stays a variable instead of becoming its literal (a built-in
 *   such as `{{$guid}}` matches any value of its own shape);
 * - keeps the tab's body mode (Form/Urlencoded rows) when the recorded body fits it.
 */

export type RestoreBodyMode = 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary'

export interface HistoryRestoreInput {
  entry: JournalEntry
  /** Path templates to match the recorded URL against, in order — the tab's current draft
   *  path first, then the endpoint's saved path. */
  pathTemplates: string[]
  current: {
    headers: RequestHeader[]
    queryParams: QueryParamRow[]
    pathParams: Record<string, string>
    body: string
    bodyMode: RestoreBodyMode
    formRows: FormBodyRow[]
    urlencodedRows: FormBodyRow[]
    /** The tab's Form-data rows, read when the recording is a Form-data send. */
    multipartRows?: MultipartRow[]
  }
  /** Header names the request builder adds on its own: project defaults and auth. */
  injectedHeaderKeys: string[]
  /** Header names the effective auth adds on its own (e.g. `Authorization`). A masked
   *  header dropped because it's injected is `auth` when its key is here, otherwise
   *  `default-header`. */
  authHeaderKeys?: string[]
  /** Query-param names auth adds on its own (API key in query). */
  injectedQueryKeys: string[]
  /** Resolves a `{{template}}` against the tab's current variable scopes. */
  resolve: (template: string) => string
  /** Which variable names are secrets (`useSecretKeyTest`); the name guess when omitted. */
  isSecretKey?: SecretKeyTest
}

export interface HistoryRestore {
  method: HttpMethod | null
  /** `path?query`, with the path taken from the matched template. */
  url: string
  headers: RequestHeader[]
  queryParams: QueryParamRow[]
  pathParams: Record<string, string>
  body: string
  bodyMode: RestoreBodyMode
  formRows: FormBodyRow[]
  urlencodedRows: FormBodyRow[]
  /** The Form-data rows of a recorded Form-data send (`bodyMode` is `multipart`), or the tab's own Form-data rows
   *  plus the Binary row of a recorded Binary send (`bodyMode` is `binary`); absent for any other body,
   *  which leaves the tab's own Form-data rows alone. */
  multipartRows?: MultipartRow[]
  /** False when the recorded URL didn't match any path template — the current path is
   *  kept and the caller should say so. */
  pathMatched: boolean
  /** True when the path only matched once its `{{variables}}` were ignored — one of them
   *  now resolves differently than when this was sent (e.g. another environment's
   *  baseUrl), so the next Send goes somewhere else. The caller should say so. */
  pathVariablesChanged: boolean
  /** Recorded values that were intentionally not restored, with why — the caller turns
   *  these into the "what it kept" lines of the History load note. */
  kept: KeptHiddenValue[]
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** `resolve(template)` is what was `recorded`. A built-in is new on every resolve, so it matches any
 *  value of its own shape instead. */
function resolvesTo(template: string, recorded: string, resolve: (template: string) => string): boolean {
  const held = holdDynamicMarkers(template)
  const resolved = resolve(held)
  if (held === template) return resolved === recorded
  // Splitting on the capturing group alternates plain text and built-in indexes.
  const pattern = resolved
    .split(new RegExp(HELD_MARKER_SOURCE))
    .map((part, i) => (i % 2 ? DYNAMIC_VARIABLES[Number(part)].pattern : escapeRegExp(part)))
    .join('')
  return new RegExp(`^${pattern}$`).test(recorded)
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

function splitUrl(url: string): { path: string; query: string } {
  const hashIndex = url.indexOf('#')
  const withoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const queryIndex = withoutHash.indexOf('?')
  return queryIndex === -1
    ? { path: withoutHash, query: '' }
    : { path: withoutHash.slice(0, queryIndex), query: withoutHash.slice(queryIndex + 1) }
}

/** Matches the end of `recordedPath` against `template` (with `{{vars}}` resolved first),
 *  returning each `:name` segment's recorded value, or `null` when it doesn't match. */
export function matchPathTemplate(
  template: string,
  recordedPath: string,
  resolve: (template: string) => string,
  { anyVariable = false }: { anyVariable?: boolean } = {},
): Record<string, string> | null {
  // Trailing slashes are ignored on both sides; a root template matches any URL.
  // `anyVariable` skips resolving, so every `{{var}}` matches anything — for a variable
  // whose value has changed since the send (e.g. a different environment's baseUrl).
  const resolvedTemplate = (anyVariable ? template : resolve(holdDynamicMarkers(template))).replace(/\/+$/, '')
  if (resolvedTemplate === '') return {}
  // A `{{var}}` still unresolved after `resolve` (e.g. an imported `{{baseUrl}}/users`
  // prefix with no such variable defined) stood for something at send time we can't
  // know now — it matches anything rather than failing the whole match.
  const TOKEN = new RegExp(`\\{\\{[^}]+}}|(?<=\\/):([A-Za-z_][A-Za-z0-9_-]*)(?=\\/|$)|${HELD_MARKER_SOURCE}`, 'g')
  const keys: string[] = []
  let pattern = ''
  let lastIndex = 0
  for (const match of resolvedTemplate.matchAll(TOKEN)) {
    pattern += escapeRegExp(resolvedTemplate.slice(lastIndex, match.index))
    if (match[1] !== undefined) {
      pattern += '([^/]+)'
      keys.push(match[1])
    } else if (match[2] !== undefined) {
      pattern += DYNAMIC_VARIABLES[Number(match[2])].pattern
    } else {
      pattern += '.*?'
    }
    lastIndex = (match.index ?? 0) + match[0].length
  }
  pattern += escapeRegExp(resolvedTemplate.slice(lastIndex))
  const result = new RegExp(`${pattern}$`).exec(recordedPath.replace(/\/+$/, ''))
  if (!result) return null
  // Values stay exactly as sent (not URL-decoded): Send inserts path-param values raw,
  // so decoding `a%2Fb` to `a/b` would change the route on the next Send.
  return Object.fromEntries(keys.map((key, i) => [key, result[i + 1] ?? '']))
}

/** `a=b&c=d` split into raw pairs — no decoding, matching how the URL bar and ParamsEditor
 *  hold query values (Send appends the draft URL's query string as-is). */
export function rawQueryPairs(query: string): Array<{ key: string; value: string }> {
  return query.split('&').filter(Boolean).map((part) => {
    const eq = part.indexOf('=')
    return eq === -1 ? { key: part, value: '' } : { key: part.slice(0, eq), value: part.slice(eq + 1) }
  })
}

function sameKey(a: string, b: string): boolean {
  return normalizeHeaderKey(a) === normalizeHeaderKey(b)
}

function defaultContentType(bodyMode: RestoreBodyMode): string {
  return bodyMode === 'urlencoded' ? 'application/x-www-form-urlencoded' : 'application/json'
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function buildHistoryRestore(input: HistoryRestoreInput): HistoryRestore {
  const { entry, current, resolve } = input
  /** The current draft's template when it still resolves to what was recorded, else the recorded literal. */
  const keepTemplate = (template: string | undefined, recorded: string): string =>
    template !== undefined && resolvesTo(template, recorded, resolve) ? template : recorded
  const lookup = (key: string) => {
    const reference = `{{${key}}}`
    const value = resolve(reference)
    return value === reference ? null : value
  }
  // History stores the URL with its Secret variable values masked (HIST-MASK-URL-SECRETS), so a URL part
  // is compared once its own Secret values are masked the same way: an unchanged `{{token}}` still matches.
  const urlIsMasked = holdsMaskedValue(entry.request.url)
  const resolveUrl = (template: string): string =>
    urlIsMasked ? redactSharedUrl(resolve(template), secretVariableValues([template], lookup, input.isSecretKey)) : resolve(template)
  const keepUrlTemplate = (template: string | undefined, recorded: string): string =>
    template !== undefined && resolvesTo(template, recorded, resolveUrl) ? template : recorded

  /** Recorded values the tab keeps instead of restoring, with why. */
  const kept: KeptHiddenValue[] = []

  const recorded = splitUrl(entry.request.url)

  // ── Path ────────────────────────────────────────────────────────────────
  let path = splitUrl(input.pathTemplates[0] ?? '').path
  let pathParams = current.pathParams
  let pathMatched = false
  let pathVariablesChanged = false
  // Resolved variables first; then any variable at all, in case one changed since the send.
  const attempts = [false, true].flatMap((anyVariable) => input.pathTemplates.map((candidate) => ({ candidate, anyVariable })))
  for (const { candidate, anyVariable } of attempts) {
    const templatePath = splitUrl(candidate).path
    const values = matchPathTemplate(templatePath, recorded.path, resolveUrl, { anyVariable })
    if (values) {
      path = templatePath
      pathParams = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, keepUrlTemplate(current.pathParams[key], value)]),
      )
      pathMatched = true
      pathVariablesChanged = anyVariable
      break
    }
  }

  // ── Query ───────────────────────────────────────────────────────────────
  // An auth-injected param is dropped only when the user has no enabled row of their own
  // with that name — same rule as headers.
  const queryParams: QueryParamRow[] = [
    ...rawQueryPairs(recorded.query).filter((p) => p.key).flatMap((p) => {
      const existing = current.queryParams.find((q) => q.enabled && q.key === p.key)
      if (!existing && input.injectedQueryKeys.some((k) => k === safeDecode(p.key))) {
        // The auth adds this param again on Send, so it isn't restored as a row; a masked one
        // is named in the note as kept.
        if (p.value === REDACTED_HEADER_VALUE) kept.push({ location: 'query', name: p.key, keptBy: 'auth' })
        return []
      }
      // A masked credential was never stored — keep the user's own row, if any.
      if (p.value === REDACTED_HEADER_VALUE) {
        if (existing) {
          kept.push({ location: 'query', name: p.key, keptBy: 'own-value' })
          return [existing]
        }
        // No row of the user's own and nothing adding it: there's no row for it at all.
        kept.push({ location: 'query', name: p.key, keptBy: 'left-out' })
        return []
      }
      return [{ key: p.key, value: keepUrlTemplate(existing?.value, p.value), enabled: true }]
    }),
    // Rows that were disabled (so never sent) stay exactly as the user left them.
    ...current.queryParams.filter((q) => !q.enabled),
  ]
  const qs = queryParams
    .filter((p) => p.enabled && p.key.trim())
    .map((p) => `${p.key.trim()}=${p.value}`)
    .join('&')

  // ── Body ────────────────────────────────────────────────────────────────
  const recordedBody = entry.request.body ?? ''
  let bodyMode: RestoreBodyMode = current.bodyMode
  let body = ''
  // Disabled rows were never sent, so the recorded body can't contain them — keep them as they are.
  const disabledFormRows = current.formRows.filter((r) => !r.enabled)
  const disabledUrlencodedRows = current.urlencodedRows.filter((r) => !r.enabled)
  let formRows: FormBodyRow[] = disabledFormRows
  let urlencodedRows: FormBodyRow[] = disabledUrlencodedRows
  let multipartRows: MultipartRow[] | undefined
  const recordedParts = entry.request.multipart
  if (recordedParts && recordedParts.length > 0) {
    // A Form-data send comes back as Form-data rows, never as text. Disabled rows were never recorded.
    bodyMode = 'multipart'
    const own = current.multipartRows ?? []
    // Each of the tab's own rows is used for one recorded field at most, so two fields with one name keep two ids.
    const spare = own.filter((r) => r.enabled)
    multipartRows = [
      ...partsToMultipartRows(recordedParts).map((row) => {
        const at = spare.findIndex((r) => r.kind === row.kind && r.key === row.key && (row.kind === 'file' ? (r.fileName ?? '') === (row.fileName ?? '') : true))
        const existing = at === -1 ? undefined : spare.splice(at, 1)[0]
        // A masked credential was never stored — the user's own row (its `{{password}}`) is the best we have.
        if (existing && row.kind === 'text' && holdsMaskedValue(row.value)) {
          kept.push({ location: 'body', name: row.key, keptBy: 'own-value' })
          return existing
        }
        // The same file as the tab's own row stays picked (same id); a text value keeps its `{{template}}`.
        if (existing && row.kind === 'file') return { ...row, id: existing.id, fileSize: existing.fileSize ?? row.fileSize }
        return existing ? { ...row, value: keepTemplate(existing.value, row.value), id: existing.id } : row
      }),
      ...own.filter((r) => !r.enabled || r.kind === 'binary'),
    ]
  } else if (entry.request.binary) {
    // A Binary send comes back as the Binary body naming its file, never as the description text. The tab's own
    // Form-data rows stay for a switch back; a file already picked under the same name stays picked.
    const file = entry.request.binary
    bodyMode = 'binary'
    const own = current.multipartRows ?? []
    const ownBinary = own.find((r) => r.kind === 'binary' && (r.fileName ?? '') === file.fileName)
    const binaryRow = ownBinary
      ? { ...ownBinary, fileSize: ownBinary.fileSize ?? file.size }
      : { ...newBinaryRow(file.fileName), id: file.fileId, fileSize: file.size }
    multipartRows = [...own.filter((r) => r.kind !== 'binary'), binaryRow]
    // The text a saved Binary body holds, so restoring the file the tab already has is no Body change.
    body = serializeBinaryBody([binaryRow])
  } else if (recordedBody) {
    if (bodyMode === 'form') {
      let parsed: unknown = null
      try { parsed = JSON.parse(recordedBody) } catch { /* not JSON */ }
      // `{}` stays Raw: no rows would send no body at all, not the recorded empty object.
      if (isPlainObject(parsed) && Object.keys(parsed).length > 0) {
        formRows = [
          ...Object.entries(parsed).map(([key, value]) => {
            const existing = current.formRows.find((r) => r.enabled && r.key === key)
            // A masked credential was never stored — the user's own row (its `{{password}}`) is the best we have.
            if (existing && holdsMaskedValue(value)) {
              kept.push({ location: 'body', name: key, keptBy: 'own-value' })
              return existing
            }
            // Only text can keep the user's `{{variable}}` template; a typed value is restored as recorded.
            const row = typeof value === 'string'
              ? { id: crypto.randomUUID(), key, value: keepTemplate(existing?.value, value), enabled: true }
              : jsonValueToFormRow(key, value)
            return { ...row, id: existing?.id ?? row.id }
          }),
          ...disabledFormRows,
        ]
        body = serializeFormRowsToJson(formRows)
      } else {
        bodyMode = 'raw'
      }
    } else if (bodyMode === 'urlencoded') {
      const looksUrlencoded = !/^\s*[[{]/.test(recordedBody) && recordedBody.includes('=')
      if (looksUrlencoded) {
        const spare = current.urlencodedRows.filter((r) => r.enabled)
        // Each own row is used for one recorded field at most, so two fields of one name keep two ids.
        urlencodedRows = [
          ...parseFormBody(recordedBody).filter((p) => p.key).map((p) => {
            const at = spare.findIndex((r) => r.key === p.key)
            const existing = at === -1 ? undefined : spare.splice(at, 1)[0]
            if (existing && holdsMaskedValue(p.value)) {
              kept.push({ location: 'body', name: p.key, keptBy: 'own-value' })
              return existing
            }
            return { id: existing?.id ?? crypto.randomUUID(), key: p.key, value: keepTemplate(existing?.value, p.value), enabled: true }
          }),
          ...disabledUrlencodedRows,
        ]
        body = serializeUrlencodedRowsToBody(urlencodedRows)
      } else {
        bodyMode = 'raw'
      }
    }
    if (bodyMode === 'raw') {
      // The draft's body also stays when masking what it sends gives the recorded body: only its
      // credentials were masked (HIST-MASK-REQ).
      const sameOnceMasked = !!current.body && holdsMaskedValue(recordedBody) &&
        resolvesTo(current.body, recordedBody, (template) =>
          redactSharedRequestBody(resolve(template), secretVariableValues([current.body], lookup, input.isSecretKey)) ?? '')
      if (sameOnceMasked) kept.push({ location: 'body', name: '', keptBy: 'own-value' })
      body = sameOnceMasked ? current.body : keepTemplate(current.body, recordedBody)
    }
  }

  // ── Headers ─────────────────────────────────────────────────────────────
  const recordedHeaders = Object.entries(entry.request.headers)
  const headers: RequestHeader[] = []
  for (const [key, value] of recordedHeaders) {
    // Only an enabled row can have produced a recorded header — a disabled one was never
    // sent, so the recorded value came from a project default or auth instead.
    const existing = current.headers.find((h) => h.enabled && sameKey(h.key, key))
    if (value === REDACTED_HEADER_VALUE) {
      // The real value was never stored — the user's own row (if any) is the best we have. With none,
      // a header the auth or a project default adds is left out (Send adds it again); any other keeps
      // the placeholder, so Send stops with a note naming it (UX-request-header-masking-gap).
      if (existing) {
        headers.push(existing)
        kept.push({ location: 'header', name: key, keptBy: 'own-value' })
      } else if (input.injectedHeaderKeys.some((k) => sameKey(k, key))) {
        kept.push({
          location: 'header',
          name: key,
          keptBy: input.authHeaderKeys?.some((a) => sameKey(a, key)) === true ? 'auth' : 'default-header',
        })
      } else {
        headers.push({ id: crypto.randomUUID(), key, value, enabled: true })
      }
      continue
    }
    if (!existing) {
      if (input.injectedHeaderKeys.some((k) => sameKey(k, key))) continue
      // A Form-data send's Content-Type carries its boundary, which Send makes again: never a row. A Binary
      // send's is the file's type, which Send reads from the file again.
      const isDefaultContentType = bodyMode === 'binary'
        ? true
        : bodyMode === 'multipart' ? value.toLowerCase().startsWith('multipart/form-data') : value === defaultContentType(bodyMode)
      if (sameKey(key, 'content-type') && isDefaultContentType) continue
    }
    headers.push({
      id: existing?.id ?? crypto.randomUUID(),
      key: existing?.key ?? key,
      value: keepTemplate(existing?.value, value),
      enabled: true,
    })
  }
  headers.push(...current.headers.filter((h) => !h.enabled))

  const method = entry.request.method.toUpperCase() as HttpMethod
  return {
    method: HTTP_METHODS.includes(method) ? method : null,
    url: qs ? `${path}?${qs}` : path,
    headers,
    queryParams,
    pathParams,
    body,
    bodyMode,
    formRows,
    urlencodedRows,
    ...(multipartRows ? { multipartRows } : {}),
    pathMatched,
    pathVariablesChanged,
    kept,
  }
}
