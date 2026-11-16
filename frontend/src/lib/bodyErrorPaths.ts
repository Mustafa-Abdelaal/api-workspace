import type { ExecutionResponse } from '@/types/execution'
import { parseJsonContainer } from '@/lib/readableJson'

/** A 422 body of Laravel's `errors` shape: `{ "errors": { "name": ["The name field is required."] } }`.
 * Returns the messages keyed by Laravel's dotted path, or `{}` when there is nothing to mark:
 * anything other than a 422, a saved example's response, a non-object body or a body without an
 * `errors` object yields `{}`. Entries that are not arrays of strings are skipped, never thrown on.
 */
export function bodyErrorMessages(response: ExecutionResponse | null): Record<string, string[]> {
  if (!response || response.status !== 422 || response.saved) return {}
  const parsed = parseJsonContainer(response.body)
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
