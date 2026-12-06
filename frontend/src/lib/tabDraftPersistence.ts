import type { QueryParamRow } from '@/types/endpoint'
import type { ChainRule } from '@/types/chain'
import type { FormBodyRow, MultipartRow, RequestDraft, RequestHeader } from '@/types/request'
import { parseFormBody } from '@/lib/parseCurl'
import { parseJsonBodyToFormRows } from '@/lib/serializeBody'
import { parseMultipartRows } from '@/lib/multipartBody'
import { migrateAuthConfig, type AuthConfig } from '@/lib/authInjector'
import type { EndpointAuthType } from '@/types/endpoint'

// ── Unsaved drafts and the last project, kept per person across a reload ──────────
// (UX-restore-tabs-after-reload.) Namespaced by user id like the open-tab list in
// `store.ts`, so two accounts in one browser never mix. The saved copy never holds a
// credential in clear: `authDrafts` are not saved at all, and every value whose name looks
// like a secret (`isSecretName`) or that is a Bearer/Basic token is blanked unless it is a
// bare `{{variable}}` reference (a name, not a secret).
//
// A blanked value that was the endpoint's own saved value gets a marker instead of being
// lost: the tab's next seed from the server (`refillRedacted`, called by `initDraft`) puts
// that value back, so a later Save never writes a blank over the server's real data. A
// secret the person typed themselves (different from the server's) stays blank.

const DRAFTS_KEY = 'postboy:tab-drafts'
const LAST_PROJECT_KEY = 'postboy:last-project'

/** The tab types whose drafts survive a reload: the same ones the open-tab list keeps. */
const NON_PERSISTED_TAB_TYPES = new Set(['scratchpad', 'scenario', 'example', 'history'])

/** What `store.ts` hands over: the draft slices and the tabs they belong to. */
export interface DraftSlices {
  requestDrafts: Record<string, RequestDraft>
  queryParamDrafts: Record<string, QueryParamRow[]>
  pathParamDrafts: Record<string, Record<string, string>>
  bodyModes: Record<string, 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary'>
  formRows: Record<string, FormBodyRow[]>
  urlencodedRows: Record<string, FormBodyRow[]>
  /** Form-data rows; a File row keeps its key and file name only, never the file. */
  multipartRows: Record<string, MultipartRow[]>
  chainRules: Record<string, ChainRule[]>
  saveStatus: Record<string, 'saved' | 'saving' | 'unsaved'>
}

/** The endpoint's saved values a tab was seeded from (a subset of `store.ts`'s `DraftSeedDefaults`). */
export interface ServerValues {
  url: string
  headers?: RequestHeader[]
  queryParams?: QueryParamRow[]
  pathParams?: Record<string, string>
  body?: string
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
}

/** An endpoint tab's auth draft (`store.ts` `authDrafts`). Never saved across a reload. */
export interface AuthDraft {
  authType: EndpointAuthType
  config: AuthConfig
}

/** The blanked values of one tab that held the endpoint's saved value, by where they sit. */
export interface RedactionMarks {
  /** Query names in the URL. */
  url?: string[]
  /** Header names, lower-case. */
  headers?: string[]
  query?: string[]
  path?: string[]
  /** Form row key paths, JSON-encoded arrays of keys. */
  form?: string[]
  urlencoded?: string[]
  /** Form-data Text row keys, JSON-encoded arrays of one key (kept apart from Urlencoded's: the same key may sit in both). */
  multipart?: string[]
  /** JSON body paths, JSON-encoded arrays of keys and indexes. */
  body?: string[]
  /** A non-JSON raw body that was dropped whole. */
  rawBody?: true
}

/** What is read back: the same slices, minus the save status (only the unsaved tab ids), plus the markers. */
export type RestoredDrafts = Omit<DraftSlices, 'saveStatus'> & {
  saveStatus: Record<string, 'unsaved'>
  redactionMarks: Record<string, RedactionMarks>
}

export const EMPTY_RESTORED_DRAFTS: RestoredDrafts = {
  requestDrafts: {},
  queryParamDrafts: {},
  pathParamDrafts: {},
  bodyModes: {},
  formRows: {},
  urlencodedRows: {},
  multipartRows: {},
  chainRules: {},
  saveStatus: {},
  redactionMarks: {},
}

function _suffix(userId: string | null): string {
  return userId ?? '__anonymous__'
}

export function draftsStorageKey(userId: string | null): string {
  return `${DRAFTS_KEY}:${_suffix(userId)}`
}

export function lastProjectStorageKey(userId: string | null): string {
  return `${LAST_PROJECT_KEY}:${_suffix(userId)}`
}

// ── Secret names ──────────────────────────────────────────────────────────────

const SECRET_WORDS = new Set(['auth', 'authorization', 'credential', 'credentials'])
/** Also matched at the end of a run-together word (`accesstoken`, `xapikey`). */
const SECRET_ENDINGS = ['token', 'tokens', 'secret', 'secrets', 'password', 'passwords', 'passwd', 'apikey']
/** `key` alone is too common (`sort_key`, `key_id`): it counts only after one of these words, or on its own. */
const KEY_QUALIFIERS = new Set(['api', 'access', 'secret', 'private', 'client', 'auth', 'session', 'signing', 'encryption'])

function _words(name: string): string[] {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

/** A name that looks like a credential, matched by whole word (`authToken`, `X-Api-Key`, `client_secret`),
 *  so ordinary names that only contain one (`author`, `keyword`, `sort_key`, `authorized`) are not. */
export function isSecretName(name: string): boolean {
  const words = _words(name)
  return words.some((w, i) =>
    SECRET_WORDS.has(w) ||
    SECRET_ENDINGS.some((end) => w.endsWith(end)) ||
    (w === 'key' && (words.length === 1 || KEY_QUALIFIERS.has(words[i - 1] ?? ''))))
}

// ── Secret blanking ───────────────────────────────────────────────────────────

const VARIABLE_REFERENCE = /^\s*(?:(?:Bearer|Basic)\s+)?\{\{[^{}]+\}\}\s*$/i
const LITERAL_CREDENTIAL = /^\s*(?:Bearer|Basic)\s+(?!\{\{)\S/i
const URL_QUERY_PAIR = /([?&])([^=&#]+)=([^&#]*)/g

/** A value that must not be saved: under a secret-looking name (and not a bare `{{variable}}`),
 *  or a literal Bearer/Basic credential under any name. */
function isSecretValue(key: string, value: string): boolean {
  if (!value || VARIABLE_REFERENCE.test(value)) return false
  return isSecretName(key) || LITERAL_CREDENTIAL.test(value)
}

type JsonPath = Array<string | number>

function _urlQuery(url: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of url.matchAll(URL_QUERY_PAIR)) if (!out.has(m[2])) out.set(m[2], m[3])
  return out
}

function _formIndex(rows: FormBodyRow[] | null | undefined, prefix: string[] = [], out = new Map<string, FormBodyRow>()): Map<string, FormBodyRow> {
  for (const r of rows ?? []) {
    const path = [...prefix, r.key]
    out.set(JSON.stringify(path), r)
    _formIndex(r.children, path, out)
  }
  return out
}

function _getAt(value: unknown, path: JsonPath): unknown {
  let cur = value
  for (const step of path) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string | number, unknown>)[step]
  }
  return cur
}

function _setAt(root: unknown, path: JsonPath, value: unknown): void {
  const parent = _getAt(root, path.slice(0, -1))
  if (parent !== null && typeof parent === 'object') (parent as Record<string | number, unknown>)[path[path.length - 1]] = value
}

function _parseJson(text: string | undefined): { ok: true; value: unknown } | { ok: false } {
  if (!text) return { ok: false }
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false }
  }
}

/** The indentation a JSON body was written with, so a rewritten body keeps its look. */
function _indentOf(text: string): string | number {
  return /\n([ \t]+)\S/.exec(text)?.[1] ?? 0
}

/** Blanks one tab's secret values and notes which of them held the server's own value. */
class TabRedactor {
  readonly marks: RedactionMarks = {}
  /** How many blanked values were typed by the person (not the endpoint's own saved value), so they cannot come back. */
  typedSecrets = 0
  private readonly server: ServerValues | undefined

  constructor(server: ServerValues | undefined) {
    this.server = server
  }

  private mark(kind: Exclude<keyof RedactionMarks, 'rawBody'>, name: string, value: string, serverValue: unknown): void {
    if (this.server === undefined || serverValue === undefined || String(serverValue) !== value) {
      this.typedSecrets++
      return
    }
    const list = (this.marks[kind] ??= [])
    if (!list.includes(name)) list.push(name)
  }

  url(url: string): string {
    const server = this.server ? _urlQuery(this.server.url) : null
    return url.replace(URL_QUERY_PAIR, (whole, sep: string, key: string, value: string) => {
      if (!isSecretValue(key, value)) return whole
      this.mark('url', key, value, server?.get(key))
      return `${sep}${key}=`
    })
  }

  headers(headers: RequestHeader[]): RequestHeader[] {
    return headers.map((h) => {
      if (!isSecretValue(h.key, h.value)) return h
      const name = h.key.toLowerCase()
      this.mark('headers', name, h.value, this.server?.headers?.find((s) => s.key.toLowerCase() === name)?.value)
      return { ...h, value: '' }
    })
  }

  query(rows: QueryParamRow[]): QueryParamRow[] {
    return rows.map((r) => {
      if (!isSecretValue(r.key, r.value)) return r
      this.mark('query', r.key, r.value, this.server?.queryParams?.find((s) => s.key === r.key)?.value)
      return { ...r, value: '' }
    })
  }

  path(params: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(params).map(([k, v]) => {
      if (!isSecretValue(k, v)) return [k, v]
      this.mark('path', k, v, this.server?.pathParams?.[k])
      return [k, '']
    }))
  }

  formRows(rows: FormBodyRow[], kind: 'form' | 'urlencoded' | 'multipart'): FormBodyRow[] {
    const server = kind === 'form'
      ? _formIndex(this.server ? parseJsonBodyToFormRows(this.server.body ?? '') : null)
      : kind === 'multipart'
        ? new Map((parseMultipartRows(this.server?.body) ?? []).filter((p) => p.kind === 'text').map((p) => [JSON.stringify([p.key]), { value: p.value }]))
        : new Map((this.server?.body ? parseFormBody(this.server.body) : []).map((p) => [JSON.stringify([p.key]), { value: p.value }]))
    const walk = (list: FormBodyRow[], prefix: string[]): FormBodyRow[] => list.map((r) => {
      const path = [...prefix, r.key]
      const secret = isSecretValue(r.key, r.value)
      if (secret) this.mark(kind, JSON.stringify(path), r.value, server.get(JSON.stringify(path))?.value)
      const next: FormBodyRow = { ...r, value: secret ? '' : r.value }
      if (r.children) next.children = secret ? [] : walk(r.children, path)
      return next
    })
    return walk(rows, [])
  }

  /** A raw body: JSON has its secret-named values blanked; anything else that mentions a secret-like
   *  word is dropped whole (it cannot be parsed to find which part is the secret). */
  body(body: string): string {
    if (!body) return body
    const parsed = _parseJson(body)
    if (!parsed.ok) {
      if (!isSecretName(body) && !LITERAL_CREDENTIAL.test(body)) return body
      if (this.server?.body === body) this.marks.rawBody = true
      else this.typedSecrets++
      return ''
    }
    const server = _parseJson(this.server?.body)
    let changed = false
    const walk = (value: unknown, key: string, path: JsonPath): unknown => {
      if (Array.isArray(value)) return value.map((item, i) => walk(item, key, [...path, i]))
      if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, walk(v, k, [...path, k])]))
      }
      if ((typeof value === 'string' || typeof value === 'number') && isSecretValue(key, String(value))) {
        changed = true
        const serverValue = server.ok ? _getAt(server.value, path) : undefined
        if (serverValue === value) this.mark('body', JSON.stringify(path), String(value), serverValue)
        else this.typedSecrets++
        return ''
      }
      return value
    }
    const redacted = walk(parsed.value, '', [])
    return changed ? JSON.stringify(redacted, null, _indentOf(body)) : body
  }
}

// ── Refill from the server ────────────────────────────────────────────────────

/** The slices `refillRedacted` reads and may return for one tab. */
export type RefillSlices = Pick<DraftSlices, 'requestDrafts' | 'queryParamDrafts' | 'pathParamDrafts' | 'formRows' | 'urlencodedRows' | 'multipartRows'>

/** Puts back the server's own value into every marked blank of one tab (only where it is still blank). */
export function refillRedacted(tabId: string, marks: RedactionMarks, server: ServerValues, state: RefillSlices): Partial<RefillSlices> {
  const patch: Partial<RefillSlices> = {}
  const draft = state.requestDrafts[tabId]
  if (draft) {
    let { url, headers, body } = draft
    if (marks.url?.length) {
      const serverQuery = _urlQuery(server.url)
      url = url.replace(URL_QUERY_PAIR, (whole, sep: string, key: string, value: string) =>
        !value && marks.url?.includes(key) && serverQuery.has(key) ? `${sep}${key}=${serverQuery.get(key)}` : whole,
      )
    }
    if (marks.headers?.length) {
      headers = headers.map((h) => {
        const name = h.key.toLowerCase()
        const serverValue = server.headers?.find((s) => s.key.toLowerCase() === name)?.value
        return !h.value && marks.headers?.includes(name) && serverValue !== undefined ? { ...h, value: serverValue } : h
      })
    }
    if (marks.rawBody && !body && server.body) body = server.body
    if (marks.body?.length) {
      const current = _parseJson(body)
      const serverJson = _parseJson(server.body)
      if (current.ok && serverJson.ok) {
        for (const encoded of marks.body) {
          const path = JSON.parse(encoded) as JsonPath
          const serverValue = _getAt(serverJson.value, path)
          if (_getAt(current.value, path) === '' && serverValue !== undefined) _setAt(current.value, path, serverValue)
        }
        // Back to the exact server text when nothing else changed, so its formatting survives too.
        body = JSON.stringify(current.value) === JSON.stringify(serverJson.value)
          ? (server.body ?? body)
          : JSON.stringify(current.value, null, _indentOf(body))
      }
    }
    if (url !== draft.url || headers !== draft.headers || body !== draft.body) {
      patch.requestDrafts = { ...state.requestDrafts, [tabId]: { ...draft, url, headers, body } }
    }
  }
  const rows = state.queryParamDrafts[tabId]
  if (rows && marks.query?.length) {
    patch.queryParamDrafts = {
      ...state.queryParamDrafts,
      [tabId]: rows.map((r) => {
        const serverValue = server.queryParams?.find((s) => s.key === r.key)?.value
        return !r.value && marks.query?.includes(r.key) && serverValue !== undefined ? { ...r, value: serverValue } : r
      }),
    }
  }
  const params = state.pathParamDrafts[tabId]
  if (params && marks.path?.length) {
    patch.pathParamDrafts = {
      ...state.pathParamDrafts,
      [tabId]: Object.fromEntries(Object.entries(params).map(([k, v]) =>
        [k, !v && marks.path?.includes(k) && server.pathParams?.[k] !== undefined ? server.pathParams[k] : v])),
    }
  }
  const form = state.formRows[tabId]
  if (form && marks.form?.length) {
    const serverRows = _formIndex(parseJsonBodyToFormRows(server.body ?? ''))
    const walk = (list: FormBodyRow[], prefix: string[]): FormBodyRow[] => list.map((r) => {
      const key = JSON.stringify([...prefix, r.key])
      const serverRow = serverRows.get(key)
      if (!r.value && marks.form?.includes(key) && serverRow) {
        const next: FormBodyRow = { ...r, value: serverRow.value }
        if (serverRow.children) next.children = serverRow.children
        else delete next.children
        return next
      }
      return r.children ? { ...r, children: walk(r.children, [...prefix, r.key]) } : r
    })
    patch.formRows = { ...state.formRows, [tabId]: walk(form, []) }
  }
  const encoded = state.urlencodedRows[tabId]
  if (encoded && marks.urlencoded?.length) {
    const serverPairs = server.body ? parseFormBody(server.body) : []
    patch.urlencodedRows = {
      ...state.urlencodedRows,
      [tabId]: encoded.map((r) => {
        const serverValue = serverPairs.find((p) => p.key === r.key)?.value
        return !r.value && marks.urlencoded?.includes(JSON.stringify([r.key])) && serverValue !== undefined ? { ...r, value: serverValue } : r
      }),
    }
  }
  const multipart = state.multipartRows[tabId]
  if (multipart && marks.multipart?.length) {
    const serverTexts = (parseMultipartRows(server.body) ?? []).filter((p) => p.kind === 'text')
    patch.multipartRows = {
      ...state.multipartRows,
      [tabId]: multipart.map((r) => {
        const serverValue = serverTexts.find((p) => p.key === r.key)?.value
        return r.kind === 'text' && !r.value && marks.multipart?.includes(JSON.stringify([r.key])) && serverValue !== undefined ? { ...r, value: serverValue } : r
      }),
    }
  }
  return patch
}

// ── Write ───────────────────────────────────────────────────────────────────────

function _pick<T>(record: Record<string, T>, ids: Set<string>, map: (v: T, id: string) => T = (v) => v): Record<string, T> {
  const out: Record<string, T> = {}
  for (const id of ids) if (record[id] !== undefined) out[id] = map(record[id], id)
  return out
}

/**
 * Saves the drafts of every open endpoint and project tab with unsaved changes for `userId` (no-op without one).
 * `serverValues` are the endpoint values each tab was last seeded from (known only once the tab has been shown
 * since the reload); a tab without them keeps the markers it was restored with (`carriedMarks`).
 */
/** The tabs whose drafts a reload keeps: open, unsaved, and of a type that persists. */
function _persistedTabIds(tabs: ReadonlyArray<{ id: string; type: string }>, state: DraftSlices): Set<string> {
  // Only a tab with unsaved changes is kept: a saved tab re-seeds from the server, so a stale
  // copy of it can never hide a change someone else made in the meantime.
  return new Set(
    tabs.filter((t) => !NON_PERSISTED_TAB_TYPES.has(t.type) && state.saveStatus[t.id] === 'unsaved').map((t) => t.id),
  )
}

/** The saved copy of each kept tab's slices, with secrets blanked, and the redactor that did it per tab. */
function _redactSlices(ids: Set<string>, state: DraftSlices, serverValues: Readonly<Record<string, ServerValues>>) {
  const redactors = new Map([...ids].map((id) => [id, new TabRedactor(serverValues[id])]))
  const r = (id: string): TabRedactor => redactors.get(id) as TabRedactor
  const slices = {
    requestDrafts: _pick(state.requestDrafts, ids, (d, id) => ({ ...d, url: r(id).url(d.url), headers: r(id).headers(d.headers), body: r(id).body(d.body) })),
    queryParamDrafts: _pick(state.queryParamDrafts, ids, (rows, id) => r(id).query(rows)),
    pathParamDrafts: _pick(state.pathParamDrafts, ids, (params, id) => r(id).path(params)),
    bodyModes: _pick(state.bodyModes, ids),
    formRows: _pick(state.formRows, ids, (rows, id) => r(id).formRows(rows, 'form')),
    urlencodedRows: _pick(state.urlencodedRows, ids, (rows, id) => r(id).formRows(rows, 'urlencoded')),
    // Text values are redacted like Urlencoded ones, under their own marks; a File row has no value and no bytes to keep.
    multipartRows: _pick(state.multipartRows, ids, (rows, id) => r(id).formRows(rows, 'multipart') as MultipartRow[]),
    chainRules: _pick(state.chainRules, ids),
  }
  return { slices, redactors }
}

/** The auth fields that hold a credential the person types as a literal. */
const AUTH_SECRET_FIELDS = ['token', 'password', 'client_secret'] as const

/** An auth draft carrying a typed literal credential that differs from the endpoint's saved one.
 *  Auth drafts are never saved, so after a reload the tab shows the endpoint's saved auth instead. */
function _authDraftHoldsTypedSecret(draft: AuthDraft, server: ServerValues | undefined): boolean {
  const saved = migrateAuthConfig(server?.authConfig ?? null, (server?.authType ?? 'none') as AuthConfig['type'])
  return AUTH_SECRET_FIELDS.some((field) => {
    const value = draft.config[field]
    return !!value && !VARIABLE_REFERENCE.test(value) && value !== saved[field]
  })
}

/**
 * How many open tabs hold an unsaved secret the person typed, which a reload or a logout will not bring back:
 * the saved copy blanks it (`persistDrafts`), and a value that was the endpoint's own comes back from the server,
 * so only a different one counts. Same redaction as `persistDrafts`, but nothing is written.
 */
export function countTabsWithTypedSecrets(
  tabs: ReadonlyArray<{ id: string; type: string }>,
  state: DraftSlices & { authDrafts: Record<string, AuthDraft> },
  serverValues: Readonly<Record<string, ServerValues>> = {},
): number {
  const ids = _persistedTabIds(tabs, state)
  const { redactors } = _redactSlices(ids, state, serverValues)
  return [...ids].filter((id) => {
    const draft = state.authDrafts[id]
    return (redactors.get(id)?.typedSecrets ?? 0) > 0 || (draft !== undefined && _authDraftHoldsTypedSecret(draft, serverValues[id]))
  }).length
}

export function persistDrafts(
  userId: string | null,
  tabs: ReadonlyArray<{ id: string; type: string }>,
  state: DraftSlices,
  serverValues: Readonly<Record<string, ServerValues>> = {},
  carriedMarks: Readonly<Record<string, RedactionMarks>> = {},
): void {
  if (!userId) return
  const ids = _persistedTabIds(tabs, state)
  const { slices, redactors } = _redactSlices(ids, state, serverValues)
  const payload = {
    ...slices,
    unsaved: [...ids],
    redactionMarks: Object.fromEntries([...ids].flatMap((id) => {
      const marks = serverValues[id] ? (redactors.get(id) as TabRedactor).marks : carriedMarks[id]
      return marks && Object.keys(marks).length > 0 ? [[id, marks]] : []
    })),
  }
  try {
    localStorage.setItem(draftsStorageKey(userId), JSON.stringify(payload))
  } catch {
    // Storage full or blocked: drafts simply stay in memory, as before.
  }
}

// ── Read ──────────────────────────────────────────────────────────────────────

/** The saved drafts of `userId`, limited to tabs that are still open (a draft for a tab that is
 *  gone — a deleted endpoint, a pruned project — is dropped). */
export function readPersistedDrafts(userId: string | null, openTabIds: ReadonlySet<string>): RestoredDrafts {
  if (!userId) return EMPTY_RESTORED_DRAFTS
  try {
    const raw = localStorage.getItem(draftsStorageKey(userId))
    if (!raw) return EMPTY_RESTORED_DRAFTS
    const parsed = JSON.parse(raw) as Partial<Record<keyof DraftSlices | 'redactionMarks', Record<string, unknown>>> & { unsaved?: string[] }
    const keep = <T>(record: Record<string, unknown> | undefined): Record<string, T> =>
      Object.fromEntries(Object.entries(record ?? {}).filter(([id]) => openTabIds.has(id))) as Record<string, T>
    return {
      requestDrafts: keep(parsed.requestDrafts),
      queryParamDrafts: keep(parsed.queryParamDrafts),
      pathParamDrafts: keep(parsed.pathParamDrafts),
      bodyModes: keep(parsed.bodyModes),
      formRows: keep(parsed.formRows),
      urlencodedRows: keep(parsed.urlencodedRows),
      multipartRows: keep(parsed.multipartRows),
      chainRules: keep(parsed.chainRules),
      saveStatus: Object.fromEntries(
        (parsed.unsaved ?? []).filter((id) => openTabIds.has(id)).map((id) => [id, 'unsaved' as const]),
      ),
      redactionMarks: keep(parsed.redactionMarks),
    }
  } catch {
    return EMPTY_RESTORED_DRAFTS
  }
}

export function clearPersistedDrafts(userId: string | null): void {
  localStorage.removeItem(draftsStorageKey(userId))
}

// ── Last project ──────────────────────────────────────────────────────────────

export function readLastProject(userId: string | null): string | null {
  if (!userId) return null
  try {
    return localStorage.getItem(lastProjectStorageKey(userId)) || null
  } catch {
    return null
  }
}

export function persistLastProject(userId: string | null, projectId: string): void {
  if (!userId) return
  try {
    localStorage.setItem(lastProjectStorageKey(userId), projectId)
  } catch {
    // Storage blocked: the project is simply not remembered.
  }
}

export function clearLastProject(userId: string | null): void {
  localStorage.removeItem(lastProjectStorageKey(userId))
}

