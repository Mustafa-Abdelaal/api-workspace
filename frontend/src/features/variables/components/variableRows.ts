export interface PendingVar { id: string; key: string; value: string }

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
