import type { ExecutionResponse } from '@/types/execution'
import { parseJsonContainer } from '@/lib/readableJson'

/** A 422 body of Laravel's `errors` shape: `{ "errors": { "name": ["The name field is required."] } }`.
 * Returns the messages keyed by Laravel's dotted path, or `{}` when there is nothing to mark:
 * anything other than a 422, a saved example's response, a non-object body or a body without an
 * `errors` object yields `{}`. Entries that are not arrays of strings are skipped, never thrown on.
 */
export function bodyErrorMessages(response: ExecutionResponse | null): Record<string, string[]> {
  if (!response || response.saved) return {}
  return bodyErrorMessagesFrom(response.status, response.body)
}

/** The same 422 `errors` extraction from a raw status/body pair — the source a Workflow step's
 * dry run offers (no `ExecutionResponse` wrapper). A 422 with a Laravel `errors` object yields the
 * messages keyed by dotted path; anything else (other status, undefined/non-JSON body, a body
 * without an `errors` object) yields `{}`. Entries that are not arrays of strings are skipped. */
export function bodyErrorMessagesFrom(status: number | undefined, body: string | undefined): Record<string, string[]> {
  if (status !== 422 || body === undefined) return {}
  const parsed = parseJsonContainer(body)
  if (!parsed.ok || Array.isArray(parsed.value)) return {}
  const errors = parsed.value.errors
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) return {}
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(errors)) {
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      out[key] = value
    }
  }
  return out
}

/** Laravel's dotted error path for a urlencoded row key: `a[b][0]` → `a.b.0`, a trailing `[]`
 * dropped (`tags[]` → `tags`), a plain key maps to itself. Surrounding whitespace is trimmed. */
export function urlencodedErrorPath(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) return ''
  return trimmed
    .replace(/\[([^\]]*)\]/g, (_match, inner: string) => (inner === '' ? '' : `.${inner}`))
    .replace(/^\./, '')
}

/** The messages of `path` itself, then those of every key below it (`path.street`, `items.0.name`, …)
 * in key order, minus anything in `skip`. A closed Object/List row is marked through its descendants
 * the same way an open one is. */
export function messagesForPath(
  all: Record<string, string[]>,
  path: string,
  skip: string[] = [],
): string[] {
  const messages: string[] = []
  const own = all[path]
  if (own) messages.push(...own)
  const prefix = path + '.'
  for (const key of Object.keys(all).sort()) {
    if (key.startsWith(prefix) && !skip.includes(key)) {
      messages.push(...all[key])
    }
  }
  return messages
}
