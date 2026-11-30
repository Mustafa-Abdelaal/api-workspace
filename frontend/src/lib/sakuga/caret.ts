/**
 * The viewport point of a text input's caret, so typing effects can float off the letter being
 * typed. The width of the text before the caret is measured with the input's own font, then the
 * point is kept inside the input's box.
 */
export function caretPoint(input: HTMLInputElement | HTMLTextAreaElement): { x: number; y: number } {
  const rect = input.getBoundingClientRect()
  const style = getComputedStyle(input)
  const measure = document.createElement('canvas').getContext('2d')
  let width = 0
  if (measure) {
    measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const index = input.selectionStart ?? input.value.length
    width = measure.measureText(input.value.slice(0, index)).width
  }
  const left = rect.left + (parseFloat(style.paddingLeft) || 0) + width - input.scrollLeft
  return {
    x: Math.min(rect.right - 6, Math.max(rect.left + 6, left)),
    y: rect.top + rect.height / 2,
  }
}
