/**
 * True when a keyboard event's target is somewhere the user types text — an input, a
 * textarea or a contenteditable region (a code editor included). Global shortcuts that
 * would shadow a text-editing chord (Ctrl/Cmd+Shift+V is "paste as plain text") check this
 * and stand down there.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true
  const editable = target.closest('[contenteditable]')
  return editable !== null && editable.getAttribute('contenteditable') !== 'false'
}
