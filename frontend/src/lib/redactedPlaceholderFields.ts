import { REDACTED_HEADER_VALUE } from '@/lib/headerDedupe'
import type { ExecutionRequest } from '@/types/execution'

/** Where a field lives in the Run view, so the note can open the right tab. */
export type RedactedFieldLocation = 'body' | 'headers' | 'params'

export interface RedactedField {
  /** The field's name as the user knows it: a body path (`user.password`), a header or a query key. */
  name: string
  location: RedactedFieldLocation
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '))
  } catch {
    return text
  }
}

/** The `[redacted]` pairs of an `a=b&c=d` string, by key. */
function redactedPairs(pairs: string, location: RedactedFieldLocation): RedactedField[] {
  const fields: RedactedField[] = []
  for (const pair of pairs.split('&')) {
    const eq = pair.indexOf('=')
    if (eq === -1) continue
    if (safeDecode(pair.slice(eq + 1)).includes(REDACTED_HEADER_VALUE)) {
      fields.push({ name: safeDecode(pair.slice(0, eq)) || '(no name)', location })
    }
  }
  return fields
}

function redactedJsonPaths(value: unknown, path: string, into: RedactedField[]): void {
  if (typeof value === 'string') {
    if (value.includes(REDACTED_HEADER_VALUE)) into.push({ name: path || 'body', location: 'body' })
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => redactedJsonPaths(item, `${path}[${index}]`, into))
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) redactedJsonPaths(item, path ? `${path}.${key}` : key, into)
  }
}

/**
 * The fields of a request about to be sent that still hold the `[redacted]` placeholder a shared copy
 * (History, an Example) keeps in place of a password or token (UX-send-redacted-placeholder). Load
 * into Run and an Example's Open put the tab's or endpoint's own value back where they have one; a
 * field neither has keeps the placeholder, and Send would send that text.
 */
export function redactedPlaceholderFields(request: ExecutionRequest | null | undefined): RedactedField[] {
  if (!request) return []
  const fields: RedactedField[] = []

  const queryStart = request.url.indexOf('?')
  if (queryStart !== -1) fields.push(...redactedPairs(request.url.slice(queryStart + 1).split('#')[0], 'params'))

  for (const [name, value] of Object.entries(request.headers)) {
    if (value.includes(REDACTED_HEADER_VALUE)) fields.push({ name, location: 'headers' })
  }

  const body = request.body
  if (!body) return fields
  let parsed: unknown
  let isJson = true
  try {
    parsed = JSON.parse(body)
  } catch {
    isJson = false
  }
  const bodyFields: RedactedField[] = []
  if (isJson) redactedJsonPaths(parsed, '', bodyFields)
  // A form-encoded body sends `[redacted]` percent-encoded, so its pairs are read decoded.
  else if (!/^\s*[[{]/.test(body) && body.includes('=')) bodyFields.push(...redactedPairs(body.trim(), 'body'))
  if (bodyFields.length === 0 && body.includes(REDACTED_HEADER_VALUE)) bodyFields.push({ name: 'body', location: 'body' })
  return [...fields, ...bodyFields]
}
