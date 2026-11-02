import { looksSecretLike } from '@/lib/headerDedupe'

/** A variable row as far as the Secret switch is concerned (VAR-SECRET-FLAG). `is_secret` is
 *  `true` (always masked), `false` ("this is not a secret", even if its name sounds like one) or
 *  `null`/absent (not set: the name decides, as it did before the switch existed). */
export interface SecretFlagRow {
  key: string
  is_secret?: boolean | null
}

/** Whether the variable called `key` is a secret, in the context the test was built for. */
export type SecretKeyTest = (key: string) => boolean

/** The name-only guess: what every variable without an explicit switch falls back to. */
export const nameSecretKeyTest: SecretKeyTest = looksSecretLike

/**
 * One test for a whole variable context (environment, project, global and personal rows):
 *
 * - a key switched to Secret in any row is a secret everywhere it is used;
 * - a key with a row that was never switched (`null`) and a credential-looking name stays a secret,
 *   because that row's value is hidden only by its name: a "not secret" on another row of the same key
 *   may belong to somebody else's copy (a shared value) and must never unmask this one (your own
 *   override, your private `local` environment);
 * - otherwise a key switched to "not a secret" in a row is shown, whatever its name;
 * - otherwise the name decides (`looksSecretLike`).
 *
 * So "not secret" lowers masking only when every row of the key you can see was switched off. The
 * switch can therefore never make a value visible that somebody marked, or whose name hid, in any scope.
 */
export function buildSecretKeyTest(...lists: ReadonlyArray<ReadonlyArray<SecretFlagRow>>): SecretKeyTest {
  const secret = new Set<string>()
  const notSecret = new Set<string>()
  const unswitched = new Set<string>()
  for (const rows of lists) {
    for (const row of rows) {
      const key = row.key.trim()
      if (row.is_secret === true) secret.add(key)
      else if (row.is_secret === false) notSecret.add(key)
      else unswitched.add(key)
    }
  }
  if (secret.size === 0 && notSecret.size === 0) return nameSecretKeyTest
  return (key) => {
    const name = key.trim()
    if (secret.has(name)) return true
    if (!looksSecretLike(name)) return false
    // A credential-looking name stays secret unless a row was switched off and no row still relies on the name.
    return !notSecret.has(name) || unswitched.has(name)
  }
}

/** One row's own state: its switch, else the name guess. What the row's lock button shows and saves. */
export function rowSecret(row: SecretFlagRow): boolean {
  return row.is_secret ?? looksSecretLike(row.key)
}

/** Whether a suggestion's value is masked: its own switch when the suggestion carries one, else the name guess. */
export function isSecretSuggestion(suggestion: { key: string; secret?: boolean }): boolean {
  return suggestion.secret ?? looksSecretLike(suggestion.key)
}

/** Whether `key` is masked according to a suggestion list: the first suggestion for the key that
 *  carries a switch decides (a Workflow-extracted name has none), else the name guess. */
export function isSecretInSuggestions(suggestions: ReadonlyArray<{ key: string; secret?: boolean }>, key: string): boolean {
  return suggestions.find((s) => s.key === key && s.secret !== undefined)?.secret ?? looksSecretLike(key)
}
