import type { EndpointBodyMode } from '@/types/endpoint'
import type { FormBodyRow } from '@/types/request'

export type FormRowKind = 'text' | 'number' | 'boolean' | 'null' | 'list' | 'object'

/** The typed value a `literal` row holds, or `undefined` when its text isn't a valid
 * typed value (a half-typed number, a bare `{{variable}}`) — those are sent as text. */
function parseLiteral(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

/** The type a Form row's value is sent as. */
export function formRowKind(row: FormBodyRow): FormRowKind {
  if (!row.literal) return 'text'
  const parsed = parseLiteral(row.value)
  if (typeof parsed === 'number') return 'number'
  if (typeof parsed === 'boolean') return 'boolean'
  if (parsed === null) return 'null'
  if (Array.isArray(parsed)) return 'list'
  if (parsed !== null && typeof parsed === 'object') return 'object'
  return 'text'
}

/** A row's value as plain text for an editor that only holds text (Urlencoded):
 * an empty-typed row (`null`) becomes empty, everything else keeps its text. */
export function formRowText(row: FormBodyRow): string {
  return row.literal && row.value.trim() === 'null' ? '' : row.value
}

/** Changes a row's type, keeping its text when it already fits the new type and
 * falling back to a neutral value (`0`, `true`, `[]`, `{}`) when it doesn't. Fields being
 * edited in place are dropped, so an Object or List row reads them again from its value. */
export function retypeFormRow(row: FormBodyRow, kind: FormRowKind): FormBodyRow {
  if (kind === 'text') return { ...row, literal: false, children: undefined }
  const text = row.value.trim()
  // A `{{variable}}` stays text: it is resolved on Send, and Text is what it is sent as.
  if (text.includes('{{')) return { ...row, literal: false, children: undefined }
  const parsed = parseLiteral(text)
  let value: string
  switch (kind) {
    case 'number': value = typeof parsed === 'number' ? text : '0'; break
    case 'boolean': value = typeof parsed === 'boolean' ? text : 'true'; break
    case 'null': value = 'null'; break
    case 'list': value = Array.isArray(parsed) ? text : '[]'; break
    case 'object': value = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? text : '{}'; break
  }
  return { ...row, value, literal: true, children: undefined }
}

/** Whether a row is an Object or List — a row whose fields or items open under it. */
export function isNestedFormRow(row: FormBodyRow): boolean {
  const kind = formRowKind(row)
  return kind === 'object' || kind === 'list'
}

/** The fields of an Object row or the items of a List row, as rows. Rows read from the value
 * get ids built from their place (`<row id>/<index>`), so they stay the same on every render
 * until the first edit stores them. List items have no key. */
export function formRowChildren(row: FormBodyRow): FormBodyRow[] {
  if (row.children) return row.children
  const parsed = parseLiteral(row.value)
  const entries: [string, unknown][] = Array.isArray(parsed)
    ? parsed.map((item) => ['', item])
    : Object.entries(parsed as Record<string, unknown>)
  return entries.map(([key, value], i) => ({ ...jsonValueToFormRow(key, value), id: `${row.id}/${i}` }))
}

/** An Object or List row holding `children`, its value rewritten as the JSON they send:
 * like the top-level rows, a disabled field or item and a field without a key are left out. */
function withFormRowChildren(row: FormBodyRow, children: FormBodyRow[]): FormBodyRow {
  const sent = formRowKind(row) === 'list'
    ? children.filter((child) => child.enabled).map(formRowValue)
    : formRowsToObject(children)
  return { ...row, children, value: JSON.stringify(sent) }
}

/** Edits the fields or items of the Object or List row found by following `path` (child ids)
 * down from `row`, rewriting the value of every row on the way back up. */
export function editFormRowChildren(
  row: FormBodyRow,
  path: string[],
  edit: (children: FormBodyRow[]) => FormBodyRow[],
): FormBodyRow {
  const children = formRowChildren(row)
  if (path.length === 0) return withFormRowChildren(row, edit(children))
  const [id, ...rest] = path
  return withFormRowChildren(row, children.map((child) => (child.id === id ? editFormRowChildren(child, rest, edit) : child)))
}

/** "Object · 3 fields" or "List · 1 item" — what an Object or List row shows in place of its JSON. */
export function nestedFormRowSummary(kind: FormRowKind, count: number): string {
  return kind === 'list'
    ? `List · ${count} ${count === 1 ? 'item' : 'items'}`
    : `Object · ${count} ${count === 1 ? 'field' : 'fields'}`
}

/** A List item's name for screen readers — its 1-based place ("item 1"). Items show no visible
 * label (Postman doesn't number them either); this is only the accessible name of their controls. */
export function formItemName(index: number): string {
  return `item ${index + 1}`
}

/** Where a nested row sits, as one name — "address › street" — so a control can be named by
 * its place in the body and not only by its own key. A top-level row's path is its name. */
export function formRowPath(parentPath: string, name: string): string {
  return parentPath ? `${parentPath} › ${name}` : name
}

/** A new, empty Text field or item to add to an Object or List row. */
export function newFormRowChild(): FormBodyRow {
  return { id: crypto.randomUUID(), key: '', value: '', enabled: true }
}

/** One value of a JSON object body as a Form row: text stays text, every other type
 * (number, true/false, null, list, object) becomes a typed row so it round-trips. */
export function jsonValueToFormRow(key: string, value: unknown): FormBodyRow {
  return typeof value === 'string'
    ? { id: crypto.randomUUID(), key, value, enabled: true }
    : { id: crypto.randomUUID(), key, value: JSON.stringify(value), enabled: true, literal: true }
}

/** Parses a JSON object body string into Form-mode rows, or returns `null` when the
 * body is empty, not valid JSON, or not a plain object (an array/scalar has no
 * key-value shape a Form row can represent) — callers fall back to another source
 * (DTO fields, or leaving rows empty) in that case. */
export function parseJsonBodyToFormRows(body: string): FormBodyRow[] | null {
  if (!body.trim()) return null
  try {
    const parsed: unknown = JSON.parse(body)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.entries(parsed as Record<string, unknown>).map(([key, val]) => jsonValueToFormRow(key, val))
    }
  } catch { /* non-JSON body — caller falls back */ }
  return null
}

/** Whether JSON text survives being read into rows and written back with the same values.
 * Rows are built from a parsed object, so a number with 16 or more digits (past what a
 * JavaScript number holds exactly), an empty key at any depth and a top-level whole-number key
 * (reordered ahead of the others) would come back different. Expects text that parses as a JSON object. */
function survivesRows(body: string): boolean {
  let inString = false
  let token = ''
  const flush = () => {
    const digits = token.replace(/\D/g, '')
    token = ''
    return digits.length >= 16
  }
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') {
      inString = true
      if (flush()) return false
    } else if (/[\d.eE+-]/.test(c)) {
      token += c
    } else if (flush()) {
      return false
    }
  }
  if (flush()) return false
  const parsed = JSON.parse(body) as Record<string, unknown>
  return !Object.keys(parsed).some((key) => /^\d+$/.test(key)) && !hasEmptyKey(parsed)
}

/** Whether an empty key appears at any depth — a row without a key is never sent, so a field
 * named `""` (top-level or inside an Object edited in place) would be dropped. */
function hasEmptyKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasEmptyKey)
  if (value === null || typeof value !== 'object') return false
  return Object.entries(value).some(([key, child]) => key === '' || hasEmptyKey(child))
}

/** The body mode a body opens in: Form, unless its rows can't hold it exactly (text, a list
 * at the top level, JSON with a bare `{{variable}}` in it, a value the rows would round, or
 * `{}` — no rows send no body at all, not an empty object), where Raw is the only way to send
 * it unchanged. An empty body is Form. */
export function defaultBodyMode(body: string | null | undefined): 'form' | 'raw' {
  if (!body?.trim()) return 'form'
  const rows = parseJsonBodyToFormRows(body)
  return rows !== null && rows.length > 0 && survivesRows(body) ? 'form' : 'raw'
}

/** The body mode a saved body opens in. A body saved as Raw or Form opens in Form whenever the
 * rows can hold it (`defaultBodyMode`) — Raw is the user's switch to make, not a stored default,
 * and imports and syncs before Form became the default stored JSON bodies as Raw. A saved `{}` stays
 * Raw (`defaultBodyMode`): no rows send no body at all, not an empty object. `urlencoded` and no
 * stored mode open as stored. */
export function openingBodyMode(stored: EndpointBodyMode | null | undefined, body: string | null | undefined): EndpointBodyMode | null {
  // Form-data and Binary hold files, which no other mode can: they always open as stored.
  if (stored === 'urlencoded' || stored === 'multipart' || stored === 'binary' || stored == null) return stored ?? null
  return defaultBodyMode(body)
}

/** A saved body as it reads once opened: a Raw body that opens in Form is re-written the way
 * its rows send it, so opening it doesn't count as an unsaved change. */
export function openingBody(stored: EndpointBodyMode | null | undefined, body: string | null | undefined): string {
  return stored === 'raw' && openingBodyMode(stored, body) === 'form'
    ? serializeFormRowsToJson(parseJsonBodyToFormRows(body ?? '') ?? [])
    : body ?? ''
}

/** Enabled, keyed Form-mode rows as the object a Send dispatches: text rows as
 * strings, typed rows as their number, true/false, null, list or object. */
export function formRowsToObject(rows: FormBodyRow[]): Record<string, unknown> {
  const enabled = rows.filter((r) => r.enabled && r.key.trim())
  return Object.fromEntries(enabled.map((r) => [r.key, formRowValue(r)]))
}

/** The value a row sends: its text, or for a typed row its number, true/false, null, list or object. */
function formRowValue(row: FormBodyRow): unknown {
  const typed = row.literal ? parseLiteral(row.value) : undefined
  // Text is the Text type's job: a quoted string in a typed row is sent as written.
  return typed === undefined || typeof typed === 'string' ? row.value : typed
}

/** Serializes enabled, keyed Form-mode rows into a JSON object string — the same
 * shape `setBodyMode`'s Form→Raw toggle produces, and what a Send actually dispatches. */
export function serializeFormRowsToJson(rows: FormBodyRow[]): string {
  const object = formRowsToObject(rows)
  if (Object.keys(object).length === 0) return ''
  return JSON.stringify(object, null, 2)
}

/** Serializes enabled, keyed Urlencoded-mode rows into a `key=value&...` string,
 * matching `setBodyMode`'s Urlencoded→Raw toggle and what a Send actually dispatches. */
export function serializeUrlencodedRowsToBody(rows: FormBodyRow[]): string {
  const enabled = rows.filter((r) => r.enabled && r.key.trim())
  if (enabled.length === 0) return ''
  return enabled.map((r) => `${encodeURIComponent(r.key)}=${encodeURIComponent(r.value)}`).join('&')
}
