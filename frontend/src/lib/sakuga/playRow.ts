/**
 * Postboy's anime effects (frontend/src/lib/sakuga) are adapted from Sakuga VFX by
 * finktheartist, MIT licensed — see ./LICENSE.
 */

import { playEffect } from '@/lib/sakuga'

/** A key-value editor's root carries this; its rows carry `data-kv-row` (and `data-kv-depth` in the Fields body editor). */
export const KV_EDITOR = '[data-kv-editor]'
const KV_ROW = '[data-kv-row]'

/** What a row checkbox plays: `tick` when it became checked, `untick` when it became unchecked. `anchor` is the visible box. */
export function playTick(anchor: Element | null, checked: boolean): void {
  void playEffect(anchor, checked ? 'tick' : 'untick')
}

/**
 * What "Add row" plays: `row-add` on the new row, which is the last row of the editor the
 * button sits in. The row is not in the page yet when the button is clicked, so it is looked
 * up on the next frame. `rowSelector` narrows which rows count (the Fields body editor's top level).
 */
export function playRowAdd(button: Element, rowSelector = KV_ROW): void {
  const editor = button.closest(KV_EDITOR)
  requestAnimationFrame(() => {
    const rows = editor?.querySelectorAll(rowSelector)
    const added = rows?.[rows.length - 1]
    if (added) void playEffect(added, 'row-add')
  })
}

/** What a row's remove button plays, before the row goes: `row-remove` on the row the button sits in. */
export function playRowRemove(button: Element): void {
  void playEffect(button.closest(KV_ROW), 'row-remove')
}

/**
 * What a nested "Add field" or "Add item" button plays: `row-add` on the new row, which is the
 * row just above the button's own bar (the bar carries `data-kv-add`). Looked up on the next frame.
 */
export function playNestedRowAdd(button: Element): void {
  const bar = button.closest('[data-kv-add]')
  requestAnimationFrame(() => {
    let sibling = bar?.previousElementSibling ?? null
    while (sibling && !sibling.matches(KV_ROW)) sibling = sibling.previousElementSibling
    if (sibling) void playEffect(sibling, 'row-add')
  })
}
