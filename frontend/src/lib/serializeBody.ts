import type { FormBodyRow } from '@/types/request'

/** Parses a JSON object body string into Form-mode rows, or returns `null` when the
 * body is empty, not valid JSON, or not a plain object (an array/scalar has no
 * key-value shape a Form row can represent) — callers fall back to another source
 * (DTO fields, or leaving rows empty) in that case. */
export function parseJsonBodyToFormRows(body: string): FormBodyRow[] | null {
  if (!body.trim()) return null
  try {
    const parsed: unknown = JSON.parse(body)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.entries(parsed as Record<string, unknown>).map(([key, val]) => ({
        id: crypto.randomUUID(),
        key,
        value: val === null || val === undefined ? '' : String(val),
        enabled: true,
      }))
    }
  } catch { /* non-JSON body — caller falls back */ }
  return null
}

/** Serializes enabled, keyed Form-mode rows into a JSON object string — the same
 * shape `setBodyMode`'s Form→Raw toggle produces, and what a Send actually dispatches. */
export function serializeFormRowsToJson(rows: FormBodyRow[]): string {
  const enabled = rows.filter((r) => r.enabled && r.key.trim())
  if (enabled.length === 0) return ''
  return JSON.stringify(Object.fromEntries(enabled.map((r) => [r.key, r.value])), null, 2)
}

/** Serializes enabled, keyed Urlencoded-mode rows into a `key=value&...` string,
 * matching `setBodyMode`'s Urlencoded→Raw toggle and what a Send actually dispatches. */
export function serializeUrlencodedRowsToBody(rows: FormBodyRow[]): string {
  const enabled = rows.filter((r) => r.enabled && r.key.trim())
  if (enabled.length === 0) return ''
  return enabled.map((r) => `${encodeURIComponent(r.key)}=${encodeURIComponent(r.value)}`).join('&')
}
