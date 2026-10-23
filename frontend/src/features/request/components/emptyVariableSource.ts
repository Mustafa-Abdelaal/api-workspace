import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

/**
 * Says where a defined-but-empty variable gets its blank value from, so the user knows what to
 * fill in (UX-variable-empty-resolves-green): `null` for a session value, otherwise the place
 * named after "has no value in" — the active environment's name, the project's variables or
 * the user's Global variables. Shared by the `{{var}}` chip's popover and the Run view's note.
 */
export function emptyValueWhere(
  scope: VariableSuggestion['scope'] | undefined,
  environmentName: string | null | undefined,
): string | null {
  if (scope === 'session') return null
  if (scope === 'env') return environmentName ?? 'the active environment'
  if (scope === 'project') return "the project's variables"
  return 'your Global variables'
}
