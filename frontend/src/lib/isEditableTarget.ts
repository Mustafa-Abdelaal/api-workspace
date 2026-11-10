const NON_TEXT_INPUT_TYPES = new Set(['radio', 'checkbox', 'button', 'submit', 'reset'])

/**
 * True when a keyboard event's target is somewhere the user types text — a text-entry input, a
 * textarea or a contenteditable region (a code editor included). Radios, checkboxes and buttons
 * (`<input type="button">` and the like) take no typed text, so they are not editable here. Global shortcuts that
 * would shadow a text-editing chord (Ctrl/Cmd+Shift+V is "paste as plain text") check this
 * and stand down there.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(target.type)
  const editable = target.closest('[contenteditable]')
  return editable !== null && editable.getAttribute('contenteditable') !== 'false'
}
