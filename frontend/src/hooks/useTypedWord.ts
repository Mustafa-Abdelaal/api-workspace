import { useEffect } from 'react'

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const editable = target.closest('[contenteditable]')?.getAttribute('contenteditable')
  return (editable !== undefined && editable !== null && editable !== 'false') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/**
 * Calls `onTyped` when the visitor types `word` anywhere outside a field (a document `keydown`
 * listener over a rolling buffer of the last letters; an input, a textarea, a select or an
 * editable region is ignored so typing a password never fires it). Case does not matter.
 */
export function useTypedWord(word: string, onTyped: () => void): void {
  useEffect(() => {
    const target = word.toLowerCase()
    let buffer = ''
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || isTextField(e.target)) return
      buffer = (buffer + e.key.toLowerCase()).slice(-target.length)
      if (buffer === target) {
        buffer = ''
        onTyped()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [word, onTyped])
}
