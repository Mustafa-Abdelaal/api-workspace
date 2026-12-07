import { holdsMaskedValue } from '@/lib/scenarioRunRedaction'
import { looksSecretLike, normalizeHeaderKey } from '@/lib/headerDedupe'
import { parseBinaryBody } from '@/lib/multipartBody'
import type { QueryParamRow } from '@/types/endpoint'
import type { FormBodyRow, MultipartRow, RequestHeader } from '@/types/request'

/** A tab's request reduced to the fields the History load note compares. */
export interface RequestSnapshot {
  method: string | null
  /** `path?query`, path taken from whichever template matched. */
  url: string
  pathParams: Record<string, string>
  queryParams: QueryParamRow[]
  headers: RequestHeader[]
  bodyMode: 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary'
  body: string
  formRows: FormBodyRow[]
  urlencodedRows: FormBodyRow[]
  /** The Form-data rows (never the Binary row); compared only while `bodyMode` is `multipart`. */
  multipartRows: MultipartRow[]
}

/** A recorded value the tab keeps instead of restoring — why it wasn't brought back. */
export type KeptHiddenValue = {
  location: 'header' | 'query' | 'body'
  name: string
  keptBy: 'auth' | 'login' | 'default-header' | 'own-value' | 'left-out'
}

/** Which part of the request a line is about. */
export type RequestChangeLocation = 'method' | 'path' | 'pathValue' | 'query' | 'header' | 'bodyMode' | 'body'

export interface RequestChangeLine {
  kind: 'changed' | 'added' | 'removed' | 'kept'
  label: string
  /** Where in the request the line points (a kept line's `header`/`query`/`body` is the hidden value's place). */
  location: RequestChangeLocation
  /** The row / field / variable name the line is about — `''` for the method, path, body mode and a raw body. */
  key: string
  /** Position among the enabled rows that share `key` (`?tag=a&tag=b`: 0 and 1); `0` otherwise.
   *  For headers the count covers rows whose `key` matches ignoring case. A `removed` line's
   *  `index` points into the BEFORE rows; `added` and `changed` lines point into the AFTER rows. */
  index: number
  /** `null` whenever `hidden` is set — the value is deliberately not shown. A hidden line
   *  therefore carries no old value, so Undo cannot rebuild it from the line alone: the History
   *  tab must keep the before-state next to the lines. */
  from: string | null
  /** `null` whenever `hidden` is set — the value is deliberately not shown. */
  to: string | null
  hidden: 'secret' | 'masked' | KeptHiddenValue['keptBy'] | null
  /** Only meaningful for `kept` lines: the field name, used to build the noun. */
  name?: string
}

/** A stable identity for a line — unique within one `describeRequestChanges` result. */
export function changeLineKey(line: RequestChangeLine): string {
  return `${line.kind}:${line.location}:${line.key}:${line.index}`
}

/** History compares and restores a body as text. A Form-data or Binary body has none (files are never
 * recorded), so it is read as Raw there: the tab's own rows and file are left to the Body tab. */
export function textBodyMode(mode: 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary'): 'form' | 'raw' | 'urlencoded' {
  return mode === 'multipart' || mode === 'binary' ? 'raw' : mode
}

const MODE_NAME: Record<RequestSnapshot['bodyMode'], string> = { form: 'Fields', raw: 'Raw', urlencoded: 'Urlencoded', multipart: 'Form-data', binary: 'Binary' }

/** Form-data rows as comparable rows: a File row's value is its file name. */
function multipartComparable(rows: MultipartRow[]): Array<{ key: string; value: string; enabled: boolean }> {
  return rows.filter((r) => r.kind !== 'binary').map((r) => ({ key: r.key, value: r.kind === 'file' ? r.fileName ?? '' : r.value, enabled: r.enabled }))
}

/** Cuts any value over 60 characters to 57 plus an ellipsis. */
function truncate(value: string): string {
  return value.length > 60 ? value.slice(0, 57) + '…' : value
}

function displayValue(value: string | null): string {
  if (value === null || value === '') return '(empty)'
  return truncate(value)
}

/** `masked` when the value is the `[redacted]` placeholder, `secret` when the name looks
 *  like a credential (or is `cookie`), otherwise `null`. Masked wins: a `[redacted]`
 *  credential-named field gets the actionable placeholder wording. */
function hiddenOf(value: string | null, name: string): 'secret' | 'masked' | null {
  if (value !== null && value !== undefined && holdsMaskedValue(value)) return 'masked'
  if (looksSecretLike(name) || name.toLowerCase() === 'cookie') return 'secret'
  return null
}

/** Whether a raw body text names a credential-looking JSON field (`"password":`, `"api_key":`). */
function rawBodyHoldsCredentialField(body: string): boolean {
  for (const match of body.matchAll(/"((?:[^"\\]|\\.)*)"\s*:/g)) {
    if (looksSecretLike(match[1])) return true
  }
  return false
}

function enabledRows<T extends { enabled: boolean }>(rows: T[]): T[] {
  return rows.filter((row) => row.enabled)
}

function changedLines(
  before: Array<{ key: string; value: string; enabled: boolean }>,
  after: Array<{ key: string; value: string; enabled: boolean }>,
  location: RequestChangeLocation,
  labelOf: (key: string) => string,
  { insensitive = false }: { insensitive?: boolean } = {},
): RequestChangeLine[] {
  const lines: RequestChangeLine[] = []
  const norm = (key: string) => (insensitive ? normalizeHeaderKey(key) : key)
  // Rows sharing a name are paired by position (the first `tag` with the first `tag`), not by name alone.
  const group = (rows: typeof before) => {
    const byKey = new Map<string, Array<{ key: string; value: string }>>()
    for (const row of rows) {
      if (!row.enabled) continue
      byKey.set(norm(row.key), [...(byKey.get(norm(row.key)) ?? []), row])
    }
    return byKey
  }
  const beforeByKey = group(before)
  const afterByKey = group(after)
  const afterCount = new Map<string, number>()
  for (const row of after) {
    if (!row.enabled) continue
    const n = norm(row.key)
    const index = afterCount.get(n) ?? 0
    afterCount.set(n, index + 1)
    const b = beforeByKey.get(n)?.[index]
    // A row the recording masked stays hidden once the user types its real value, whatever the name looks like.
    const hidden = hiddenOf(row.value, row.key) ?? (b && holdsMaskedValue(b.value) ? 'secret' : null)
    const hdn = hidden !== null
    const base = { label: labelOf(row.key), location, key: row.key, index, hidden }
    if (!b) {
      lines.push({ ...base, kind: 'added', from: null, to: hdn ? null : row.value })
    } else if (b.value !== row.value) {
      lines.push({ ...base, kind: 'changed', from: hdn ? null : b.value, to: hdn ? null : row.value })
    }
  }
  const beforeCount = new Map<string, number>()
  for (const row of before) {
    if (!row.enabled) continue
    const n = norm(row.key)
    const index = beforeCount.get(n) ?? 0
    beforeCount.set(n, index + 1)
    if (index < (afterByKey.get(n)?.length ?? 0)) continue
    const hidden = hiddenOf(row.value, row.key)
    lines.push({ kind: 'removed', label: labelOf(row.key), location, key: row.key, index, from: hidden !== null ? null : row.value, to: null, hidden })
  }
  return lines
}

function compareRecords(
  before: Record<string, string>,
  after: Record<string, string>,
  location: RequestChangeLocation,
  labelOf: (key: string) => string,
): RequestChangeLine[] {
  const lines: RequestChangeLine[] = []
  const seen = new Set<string>()
  for (const [key, value] of Object.entries(after)) {
    seen.add(key)
    const b = before[key]
    const hidden = hiddenOf(value, key)
    const hdn = hidden !== null
    const base = { label: labelOf(key), location, key, index: 0, hidden }
    if (b === undefined) {
      lines.push({ ...base, kind: 'added', from: null, to: hdn ? null : value })
    } else if (b !== value) {
      lines.push({ ...base, kind: 'changed', from: hdn ? null : b, to: hdn ? null : value })
    }
  }
  for (const [key, value] of Object.entries(before)) {
    if (seen.has(key)) continue
    const hidden = hiddenOf(value, key)
    lines.push({ kind: 'removed', label: labelOf(key), location, key, index: 0, from: hidden !== null ? null : value, to: null, hidden })
  }
  return lines
}

function urlPath(url: string): string {
  const queryIndex = url.indexOf('?')
  return queryIndex === -1 ? url : url.slice(0, queryIndex)
}

/** The noun used in a kept-line sentence: `Authorization header`, `parameter api_key`,
 *  `body field password`, or for a raw body `the body's passwords and tokens`. */
function keptNoun(k: KeptHiddenValue): string {
  if (k.location === 'header') return `${k.name} header`
  if (k.location === 'query') return `parameter ${k.name}`
  if (k.location === 'body') return k.name === '' ? "the body's passwords and tokens" : `body field ${k.name}`
  return ''
}

/** The `so <rest>` part of a kept-line sentence, or `null` when the line is a full
 *  special-case sentence (raw body). */
function keptRest(k: KeptHiddenValue): string | null {
  if (k.location === 'body' && k.name === '' && k.keptBy === 'own-value') return null
  switch (k.keptBy) {
    case 'login':
      return 'your current login is still used'
    case 'auth':
      return "the endpoint's own auth is still used"
    case 'default-header':
      return "the project's default header is still used"
    case 'own-value':
      return 'your own value is kept'
    case 'left-out':
      return 'and your tab has no value for it, so it was left out'
  }
}

/** Compares a tab's draft before a History load against the restored request, in the
 *  order method, path, path values, parameters, headers, body, with the `kept` lines
 *  last. Pure: no store, no DOM, no imports from `historyRestore.ts`. */
export function describeRequestChanges(before: RequestSnapshot, after: RequestSnapshot, kept: KeptHiddenValue[]): RequestChangeLine[] {
  const lines: RequestChangeLine[] = []

  // ── Method ─────────────────────────────────────────────────────────────
  if (before.method !== after.method) {
    lines.push({ kind: 'changed', label: 'Method', location: 'method', key: '', index: 0, from: before.method ?? null, to: after.method ?? null, hidden: null })
  }

  // ── Path (before `?`) ──────────────────────────────────────────────────
  const beforePath = urlPath(before.url)
  const afterPath = urlPath(after.url)
  if (beforePath !== afterPath) {
    lines.push({ kind: 'changed', label: 'Path', location: 'path', key: '', index: 0, from: beforePath, to: afterPath, hidden: null })
  }

  // ── Path values ────────────────────────────────────────────────────────
  lines.push(...compareRecords(before.pathParams, after.pathParams, 'pathValue', (name) => `Path value ${name}`))

  // ── Parameters (query) ─────────────────────────────────────────────────
  lines.push(...changedLines(enabledRows(before.queryParams), enabledRows(after.queryParams), 'query', (key) => `Parameter ${key}`))

  // ── Headers (case-insensitive keys) ────────────────────────────────────
  lines.push(...changedLines(enabledRows(before.headers), enabledRows(after.headers), 'header', (key) => `Header ${key}`, { insensitive: true }))

  // ── Body ───────────────────────────────────────────────────────────────
  if (before.bodyMode !== after.bodyMode) {
    lines.push({ kind: 'changed', label: 'Body mode', location: 'bodyMode', key: '', index: 0, from: MODE_NAME[before.bodyMode], to: MODE_NAME[after.bodyMode], hidden: null })
  } else if (before.bodyMode === 'raw') {
    if (before.body !== after.body) {
      // Either body may hold a typed credential, so the line prints neither when one does.
      // A recorded body that held a `[redacted]` value keeps both hidden: the user may have typed the real value over it.
      const hidden = hiddenOf(after.body, '') ?? (holdsMaskedValue(before.body) || rawBodyHoldsCredentialField(before.body) || rawBodyHoldsCredentialField(after.body) ? 'secret' : null)
      lines.push({
        kind: 'changed', label: 'Body', location: 'body', key: '', index: 0,
        from: hidden !== null ? null : before.body, to: hidden !== null ? null : after.body, hidden,
      })
    }
  } else if (before.bodyMode === 'binary') {
    // A Binary body is its file: the line names the file, never the JSON text that stores it.
    if (before.body !== after.body) {
      lines.push({
        kind: 'changed', label: 'Body', location: 'body', key: '', index: 0,
        from: parseBinaryBody(before.body).fileName ?? '', to: parseBinaryBody(after.body).fileName ?? '', hidden: null,
      })
    }
  } else if (before.bodyMode === 'multipart') {
    lines.push(...changedLines(enabledRows(multipartComparable(before.multipartRows)), enabledRows(multipartComparable(after.multipartRows)), 'body', (key) => `Body field ${key}`))
  } else {
    const rows = before.bodyMode === 'form' ? before.formRows : before.urlencodedRows
    const afterRows = before.bodyMode === 'form' ? after.formRows : after.urlencodedRows
    lines.push(...changedLines(enabledRows(rows), enabledRows(afterRows), 'body', (key) => `Body field ${key}`))
  }

  // ── Kept lines (hidden values, last) ───────────────────────────────────
  const keptCount = new Map<string, number>()
  for (const k of kept) {
    const id = `${k.location}:${k.name}`
    const index = keptCount.get(id) ?? 0
    keptCount.set(id, index + 1)
    lines.push({ kind: 'kept', label: keptNoun(k), location: k.location, key: k.name, index, from: null, to: null, hidden: k.keptBy, name: k.name })
  }

  return lines
}

export function changeLineText(line: RequestChangeLine): string {
  const { kind, label, from, to, hidden } = line

  // ── Kept lines — the value is deliberately not shown ───────────────────
  if (kind === 'kept') {
    if (hidden === 'own-value' && line.location === 'body' && line.name === '') {
      return "The body's passwords and tokens are hidden in History, so your own are kept."
    }
    const rest = keptRest({ location: line.location === 'query' || line.location === 'body' ? line.location : 'header', name: line.name ?? '', keptBy: hidden as KeptHiddenValue['keptBy'] })
    const conj = hidden === 'left-out' ? '' : ', so'
    return `The ${line.label} is hidden in History${conj} ${rest ?? 'your own value is kept'}.`
  }

  // ── Masked value: `[redacted]` placeholder ─────────────────────────────
  if (hidden === 'masked') {
    // A removed row holds nothing now, so there is no placeholder to type over.
    if (kind === 'removed') return `${label}: removed (the value is hidden in History)`
    return `${label}: hidden in History, so it now holds [redacted]; type the real value before you send`
  }

  // ── Secret-looking name: value never printed ───────────────────────────
  if (hidden === 'secret') {
    if (kind === 'changed') return `${label}: changed (the value is not shown)`
    if (kind === 'added') return `${label}: added (the value is not shown)`
    return `${label}: removed (the value is not shown)`
  }

  // ── Normal value lines ─────────────────────────────────────────────────
  const f = displayValue(from)
  const t = displayValue(to)
  if (kind === 'changed') return `${label}: changed from ${f} to ${t}`
  if (kind === 'added') return `${label}: added with the value ${t}`
  return `${label}: removed (was ${f})`
}
