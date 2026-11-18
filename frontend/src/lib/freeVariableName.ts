/**
 * Returns `base` unless it is already in `taken` (compared trimmed, so whitespace
 * around a taken key doesn't block it), otherwise `base_2`, `base_3`, … — the first
 * free numeric suffix. Used to name a user's own variable override when a literal
 * token is moved out of the Auth tab (`bearer_token`, `basic_password`).
 */
export function freeVariableName(base: string, taken: ReadonlyArray<string>): string {
  const takenKeys = new Set(taken.map((key) => key.trim()))
  if (!takenKeys.has(base)) return base
  let n = 2
  while (takenKeys.has(`${base}_${n}`)) n++
  return `${base}_${n}`
}
