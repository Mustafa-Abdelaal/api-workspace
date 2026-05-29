/**
 * Replaces `{{key}}` markers in `template` using first-match resolution across
 * the provided scopes (index 0 = highest priority).
 *
 * Unresolved markers are left in place so developers can see which variables
 * are missing rather than silently sending an empty string.
 *
 * Keys are trimmed before lookup so `{{ base_url }}` and `{{base_url}}` both
 * resolve to the same variable.
 */
export function interpolate(
  template: string,
  scopes: Array<Record<string, string>>,
): string {
  return template.replace(/\{\{([^}]+)}}/g, (match, rawKey: string) => {
    const key = rawKey.trim()
    for (const scope of scopes) {
      if (Object.prototype.hasOwnProperty.call(scope, key)) {
        return scope[key]
      }
    }
    return match
  })
}

/** Converts a `GlobalVariableRow[]` from the store into a plain lookup map. */
export function buildVariableMap(
  rows: Array<{ key: string; value: string }>,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const row of rows) {
    const k = row.key.trim()
    if (k) map[k] = row.value
  }
  return map
}
