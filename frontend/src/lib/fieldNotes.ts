/** The id a row's control points at with `aria-describedby`, so its team note is read with it. */
export function fieldNoteId(scope: string, rowId: string): string {
  return `field-note-${scope}-${rowId}`
}

/** The team's note keyed `<scope>:<key>` (ADR 038 §3); a header's name matches in any case, as HTTP reads it. */
export function findFieldNote(notes: Record<string, string> | null | undefined, scope: 'body' | 'query' | 'header', key: string): string | undefined {
  const name = key.trim()
  if (!notes || !name) return undefined
  const exact = notes[`${scope}:${name}`]
  if (exact !== undefined || scope !== 'header') return exact
  const wanted = `header:${name.toLowerCase()}`
  return Object.entries(notes).find(([noteKey]) => noteKey.toLowerCase() === wanted)?.[1]
}
