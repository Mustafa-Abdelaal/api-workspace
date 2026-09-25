// Pure helpers behind components/ReadableJson.tsx — kept separate so that file only
// exports components (react-refresh/only-export-components).

/** Past this, a readable tree would render synchronously and stall the tab, so readable views
 *  skip it (JsonBlock opens in JSON; the cURL preview omits its readable section) — same
 *  guard as ResponseBodyView. */
export const LARGE_JSON_THRESHOLD_BYTES = 300_000

const UPPERCASE_WORDS = new Set(['id', 'ids', 'url', 'uri', 'api', 'ip', 'uuid', 'ulid', 'dto', 'http', 'https', 'json'])

/** `created_at` → "Created at", `userId` → "User ID". The raw key stays available as the label's `title`. */
export function humanizeKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s_\-.]+/)
    .filter(Boolean)
  if (words.length === 0) return key
  return words
    .map((word, i) => {
      const lower = word.toLowerCase()
      if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase()
      return i === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower
    })
    .join(' ')
}

export function isJsonContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return value !== null && typeof value === 'object'
}

/** Parses `text` as JSON, returning the value only for an object or array — a bare JSON
 *  string/number reads fine as-is and plain text isn't JSON, so neither gets a toggle. */
export function parseJsonContainer(text: string): { ok: true; value: Record<string, unknown> | unknown[] } | { ok: false } {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return { ok: false }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    return isJsonContainer(parsed) ? { ok: true, value: parsed } : { ok: false }
  } catch {
    return { ok: false }
  }
}

