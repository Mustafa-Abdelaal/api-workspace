export interface PendingVar { id: string; key: string; value: string }

/** Whether a row named `key` passes the panel's filter box. Names only, never values, so a
 *  Secret value can't be found by typing it. */
export function matchesVariableFilter(key: string, filter: string): boolean {
  return key.toLowerCase().includes(filter.trim().toLowerCase())
}

/** Scrolls the committed row for `key` (marked `data-variable-key`) into view and focuses its
 *  first control — the name field for an editor, the reveal button for a read-only row. */
export function focusVariableRow(container: HTMLElement | null, key: string) {
  const row = Array.from(container?.querySelectorAll<HTMLElement>('[data-variable-key]') ?? []).find(
    (el) => el.dataset.variableKey === key,
  )
  if (!row) return
  row.scrollIntoView?.({ block: 'nearest' })
  row.querySelector<HTMLElement>('input, button')?.focus()
}
