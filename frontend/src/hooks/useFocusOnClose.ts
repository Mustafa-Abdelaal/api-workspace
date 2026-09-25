import { useEffect, useRef, type RefObject } from 'react'

// For inline editors (new-name / rename inputs) that unmount on Escape, Enter or blur: once
// `isOpen` flips from true to false, move focus to `targetRef` — the control that owns the
// edit — so the keyboard user isn't left on <body>. Only acts when focus actually fell to
// <body>: a blur-commit caused by tabbing or clicking elsewhere keeps focus where it went.
export function useFocusOnClose(isOpen: boolean, targetRef: RefObject<HTMLElement | null>) {
  const wasOpenRef = useRef(isOpen)

  useEffect(() => {
    if (wasOpenRef.current && !isOpen) {
      const active = document.activeElement
      if (active === null || active === document.body) targetRef.current?.focus()
    }
    wasOpenRef.current = isOpen
  }, [isOpen, targetRef])
}
