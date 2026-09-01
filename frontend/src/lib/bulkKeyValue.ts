export interface BulkKeyValueRow {
  key: string
  value: string
  enabled: boolean
}

/**
 * Parses Postman-style bulk-edit text: one `key: value` pair per line, prefixed
 * with `//` for a disabled row. Blank lines are ignored. No encoding/decoding, so
 * `{{variable}}` tokens survive the round-trip untouched.
 */
export function parseBulkKeyValue(text: string): BulkKeyValueRow[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const enabled = !line.startsWith('//')
      const body = enabled ? line : line.slice(2).trim()
      const colonIdx = body.indexOf(':')
      const key = colonIdx === -1 ? body : body.slice(0, colonIdx).trim()
      const value = colonIdx === -1 ? '' : body.slice(colonIdx + 1).trim()
      return { key, value, enabled }
    })
}

/** Inverse of parseBulkKeyValue — renders rows back into editable bulk-edit text. */
export function serializeBulkKeyValue(rows: BulkKeyValueRow[]): string {
  return rows.map((r) => `${r.enabled ? '' : '// '}${r.key ?? ''}: ${r.value ?? ''}`).join('\n')
}
