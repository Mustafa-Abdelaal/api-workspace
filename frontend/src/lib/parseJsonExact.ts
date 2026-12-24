/** A string (skipped) or a number, as they appear in a JSON text. */
const STRING_OR_NUMBER = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

/** `JSON.parse`, except a whole number past 2^53 comes back as a `bigint` with its exact digits instead
 * of the nearest double (`9007199254740993` would read `…992`). Throws as `JSON.parse` does. */
export function parseJsonExact(text: string): unknown {
  const value: unknown = JSON.parse(text)
  // Marking and re-parsing can run out of memory or stack on a body the plain parse could read.
  try {
    if (!/\d{16}/.test(text)) return value

    // Stands in for a big number across the second parse; random, so no response text can be taken for one.
    const marker = `bigint:${Math.random().toString(36).slice(2)}:`
    let found = false
    const marked = text.replace(STRING_OR_NUMBER, (token) => {
      if (!/^-?\d+$/.test(token) || Number.isSafeInteger(Number(token))) return token
      found = true
      return `"${marker}${token}"`
    })
    if (!found) return value

    return JSON.parse(marked, (_key, parsed: unknown) =>
      typeof parsed === 'string' && parsed.startsWith(marker) ? BigInt(parsed.slice(marker.length)) : parsed,
    )
  } catch {
    return value
  }
}
